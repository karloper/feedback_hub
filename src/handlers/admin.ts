/**
 * Admin handlers for enrichment operations
 */

import type { ErrorResponse } from '../types/feedback';
import type { EnrichmentQueueMessage } from '../types/queue';
import type { AIBinding } from '../enrichment/ai';
import {
  processEnrichment,
  processEnrichmentBatch,
  resetToPending,
  ProcessEnrichmentResult,
} from '../enrichment/process';

/**
 * Environment interface for admin handlers
 */
export interface AdminEnv {
  DB: D1Database;
  AI?: AIBinding;
  ENRICHMENT_QUEUE?: Queue<EnrichmentQueueMessage>;
}

/**
 * Response for single enrichment
 */
interface EnrichSingleResponse {
  success: boolean;
  id: string;
  enrichment_status: string;
  usedFallback?: boolean;
  enrichment?: {
    summary: string;
    sentiment: string;
    urgency: string;
    category: string;
    product_area: string;
    theme: string;
    confidence: number;
  };
  error?: string;
}

/**
 * Response for batch enrichment
 */
interface EnrichBatchResponse {
  processed: number;
  succeeded: number;
  failed: number;
  results: ProcessEnrichmentResult[];
}

/**
 * Response for reprocess
 */
interface ReprocessResponse {
  success: boolean;
  id: string;
  status: string;
  queued: boolean;
  error?: string;
}

/**
 * Create a JSON response with proper headers
 */
function jsonResponse(
  data: EnrichSingleResponse | EnrichBatchResponse | ReprocessResponse | ErrorResponse,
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
 * Handle POST /admin/enrich/:id
 * Enriches a single feedback item by ID using Workers AI
 *
 * Query parameters:
 * - fallback: if "true", fall back to stub on AI failure
 */
export async function handleEnrichSingle(
  request: Request,
  env: AdminEnv,
  id: string
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use POST to enrich an item',
      },
      405
    );
  }

  if (!id) {
    return jsonResponse(
      {
        error: 'Bad Request',
        details: 'Missing item ID',
      },
      400
    );
  }

  const url = new URL(request.url);
  const useFallback = url.searchParams.get('fallback') === 'true';

  const result = await processEnrichment(env.DB, id, env.AI, useFallback);

  if (!result.success && result.error === 'Item not found') {
    return jsonResponse(
      {
        error: 'Not Found',
        details: `Feedback item with ID "${id}" not found`,
      },
      404
    );
  }

  const response: EnrichSingleResponse = {
    success: result.success,
    id: result.id,
    enrichment_status: result.success ? 'complete' : 'error',
    usedFallback: result.usedFallback,
  };

  if (result.enrichment) {
    response.enrichment = result.enrichment;
  }

  if (result.error && result.error !== 'Already enriched') {
    response.error = result.error;
  }

  return jsonResponse(response, result.success ? 200 : 500);
}

/**
 * Handle POST /admin/enrich-pending
 * Enriches oldest pending items up to limit using Workers AI
 *
 * Query parameters:
 * - limit: max items to process (default 10, max 100)
 * - fallback: if "true", fall back to stub on AI failure
 */
export async function handleEnrichPending(
  request: Request,
  env: AdminEnv
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use POST to enrich pending items',
      },
      405
    );
  }

  const url = new URL(request.url);

  // Parse limit parameter
  let limit = 10;
  const limitParam = url.searchParams.get('limit');
  if (limitParam) {
    const parsed = parseInt(limitParam, 10);
    if (isNaN(parsed) || parsed < 1) {
      return jsonResponse(
        {
          error: 'Bad Request',
          details: 'limit must be a positive integer',
        },
        400
      );
    }
    limit = Math.min(parsed, 100);
  }

  const useFallback = url.searchParams.get('fallback') === 'true';

  const result = await processEnrichmentBatch(env.DB, limit, env.AI, useFallback);

  return jsonResponse(result, 200);
}

/**
 * Handle POST /admin/reprocess/:id
 * Resets an item to pending and republishes to the enrichment queue
 */
export async function handleReprocess(
  request: Request,
  env: AdminEnv,
  id: string
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use POST to reprocess an item',
      },
      405
    );
  }

  if (!id) {
    return jsonResponse(
      {
        error: 'Bad Request',
        details: 'Missing item ID',
      },
      400
    );
  }

  // Reset to pending
  const resetResult = await resetToPending(env.DB, id);

  if (!resetResult.success) {
    if (resetResult.error === 'Item not found') {
      return jsonResponse(
        {
          error: 'Not Found',
          details: `Feedback item with ID "${id}" not found`,
        },
        404
      );
    }
    return jsonResponse(
      {
        error: 'Internal Error',
        details: resetResult.error,
      },
      500
    );
  }

  // Republish to queue if available
  let queued = false;
  if (env.ENRICHMENT_QUEUE) {
    await env.ENRICHMENT_QUEUE.send({
      id,
      queued_at: new Date().toISOString(),
    });
    queued = true;
  }

  const response: ReprocessResponse = {
    success: true,
    id,
    status: 'pending',
    queued,
  };

  return jsonResponse(response, 200);
}
