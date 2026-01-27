import type {
  FeedbackEventNormalized,
  IngestResponse,
  IngestResponseItem,
  ErrorResponse,
} from '../types/feedback';
import { parseAndValidateBody } from '../utils/validation';
import { normalizeFeedbackBatch } from '../utils/normalization';
import { computeDedupeKeys } from '../utils/hash';

/**
 * Environment interface for the ingest handler
 */
interface IngestEnv {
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
 * Verify the webhook secret if configured
 * Returns null if valid, or an error Response if invalid
 */
function verifyWebhookSecret(
  request: Request,
  env: IngestEnv
): Response | null {
  // If no secret is configured, allow the request (local dev mode)
  if (!env.WEBHOOK_SECRET) {
    return null;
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

  // Build response items (minimal for speed, but useful for debugging)
  const items: IngestResponseItem[] = normalizedEvents.map((event, index) => ({
    dedupe_key: dedupeKeys[index],
    source: event.source,
    external_id: event.external_id,
    timestamp: event.timestamp,
    received_at: event.received_at,
  }));

  // TODO: In the future, this is where we would:
  // 1. Write to D1 database
  // 2. Publish to Cloudflare Queue for AI enrichment

  // For now, return accepted response
  const response: IngestResponse = {
    accepted: items.length,
    items,
  };

  // Add warning if batch is large
  if (items.length > 100) {
    response.warning = `Large batch of ${items.length} items accepted. Consider smaller batches for better reliability.`;
  }

  return jsonResponse(response, 202);
}
