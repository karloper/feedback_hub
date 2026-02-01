import type {
  IngestResponse,
  IngestResultItem,
  ErrorResponse,
} from '../types/feedback';
import type { EnrichmentQueueMessage } from '../types/queue';
import { parseAndValidateBody } from '../utils/validation';
import { normalizeFeedbackBatch } from '../utils/normalization';
import { computeDedupeKeys } from '../utils/hash';
import { insertFeedbackBatch } from '../db/feedback';

/**
 * Environment interface for the ingest handler
 */
export interface IngestEnv {
  DB: D1Database;
  ENRICHMENT_QUEUE?: Queue<EnrichmentQueueMessage>;
  WEBHOOK_SECRET?: string;
}

/**
 * Create a JSON response with proper headers
 */
function jsonResponse(
  data: IngestResponse | ErrorResponse,
  status: number
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Verify the webhook secret
 * Returns null if valid, or an error Response if invalid
 */
function verifyWebhookSecret(
  request: Request,
  env: IngestEnv
): Response | null {
  // If no secret is configured, reject the request (require secret in production)
  if (!env.WEBHOOK_SECRET) {
    return jsonResponse(
      {
        error: 'Service Unavailable',
        details: 'Authentication not configured',
      },
      503
    );
  }

  const providedSecret = request.headers.get('X-Webhook-Secret');

  if (!providedSecret) {
    return jsonResponse(
      {
        error: 'Unauthorized',
        details: 'Missing X-Webhook-Secret header',
      },
      401
    );
  }

  // Constant-time comparison to prevent timing attacks
  const secretBytes = new TextEncoder().encode(env.WEBHOOK_SECRET);
  const providedBytes = new TextEncoder().encode(providedSecret);

  if (secretBytes.length !== providedBytes.length) {
    return jsonResponse(
      {
        error: 'Forbidden',
        details: 'Invalid webhook secret',
      },
      403
    );
  }

  let mismatch = 0;
  for (let i = 0; i < secretBytes.length; i++) {
    mismatch |= secretBytes[i] ^ providedBytes[i];
  }

  if (mismatch !== 0) {
    return jsonResponse(
      {
        error: 'Forbidden',
        details: 'Invalid webhook secret',
      },
      403
    );
  }

  return null;
}

/**
 * Handle POST /api/ingest
 *
 * Accepts:
 * - Single feedback event object
 * - Array of feedback event objects (batch)
 *
 * Returns:
 * - 202 Accepted with processed items
 * - 400 Bad Request for validation errors
 * - 401 Unauthorized if secret required but missing
 * - 403 Forbidden if secret invalid
 * - 405 Method Not Allowed for non-POST
 * - 415 Unsupported Media Type if not JSON
 */
export async function handleIngest(
  request: Request,
  env: IngestEnv
): Promise<Response> {
  // Method check
  if (request.method !== 'POST') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use POST to submit feedback events',
      },
      405
    );
  }

  // Content-Type check
  const contentType = request.headers.get('Content-Type');
  if (!contentType || !contentType.includes('application/json')) {
    return jsonResponse(
      {
        error: 'Unsupported Media Type',
        details: 'Content-Type must be application/json',
      },
      415
    );
  }

  // Auth check
  const authError = verifyWebhookSecret(request, env);
  if (authError) {
    return authError;
  }

  // Parse JSON body
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      {
        error: 'Bad Request',
        details: 'Invalid JSON body',
      },
      400
    );
  }

  // Validate
  const { events, errors } = parseAndValidateBody(body);

  if (errors.length > 0) {
    return jsonResponse(
      {
        error: 'Validation Failed',
        details: errors,
      },
      400
    );
  }

  // Normalize
  const normalizedEvents = normalizeFeedbackBatch(events);

  // Compute dedupe keys
  const dedupeKeys = await computeDedupeKeys(normalizedEvents);

  // Insert into D1 with idempotency
  const insertResults = await insertFeedbackBatch(
    env.DB,
    normalizedEvents,
    dedupeKeys
  );

  // Build response
  const items: IngestResultItem[] = insertResults.map((result) => ({
    id: result.id,
    dedupe_key: result.dedupe_key,
    created: result.created,
  }));

  const createdCount = items.filter((item) => item.created).length;
  const duplicateCount = items.length - createdCount;

  // Queue newly created items for enrichment (only if queue is available)
  let queued = 0;
  if (env.ENRICHMENT_QUEUE) {
    const newItems = items.filter((item) => item.created);
    if (newItems.length > 0) {
      const messages: MessageSendRequest<EnrichmentQueueMessage>[] = newItems.map(
        (item) => ({
          body: {
            id: item.id,
            queued_at: new Date().toISOString(),
          },
        })
      );
      
      // Send messages in batch
      await env.ENRICHMENT_QUEUE.sendBatch(messages);
      queued = newItems.length;
    }
  }

  const response: IngestResponse = {
    accepted: items.length,
    created: createdCount,
    duplicates: duplicateCount,
    items,
    queued,
  };

  // Add warning if batch is large
  if (items.length > 100) {
    response.warning = `Large batch of ${items.length} items accepted. Consider smaller batches for better reliability.`;
  }

  return jsonResponse(response, 202);
}
