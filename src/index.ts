/**
 * Feedback Aggregation & Analysis Worker
 *
 * Routes:
 * - GET  /api/health              - Health check
 * - POST /api/ingest              - Webhook endpoint for feedback ingestion
 * - GET  /api/feedback            - List feedback items (paginated, filterable)
 * - GET  /api/feedback/:id        - Get single feedback item
 * - GET  /api/stats/themes        - Themes grouped by count
 * - GET  /api/stats/product-areas - Product areas grouped by count
 * - POST /admin/enrich/:id        - Enrich single item (requires X-Webhook-Secret)
 * - POST /admin/enrich-pending    - Enrich oldest pending items (requires X-Webhook-Secret)
 * - POST /admin/reprocess/:id     - Reset to pending and re-queue (requires X-Webhook-Secret)
 * - /*                            - Angular SPA served via ASSETS binding
 *
 * Queue Consumer:
 * - Processes enrichment messages from ENRICHMENT_QUEUE using Workers AI
 */

import { handleIngest } from './handlers/ingest';
import { handleFeedbackList, handleFeedbackById } from './handlers/feedback';
import { handleThemeStats, handleProductAreaStats } from './handlers/stats';
import { handleEnrichSingle, handleEnrichPending, handleReprocess } from './handlers/admin';
import { handleQueueBatch } from './handlers/queue';
import type { EnrichmentQueueMessage } from './types/queue';
import type { AIBinding } from './enrichment/ai';

/**
 * Environment bindings
 */
interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  AI?: AIBinding;
  ENRICHMENT_QUEUE?: Queue<EnrichmentQueueMessage>;
  WEBHOOK_SECRET?: string;
}

/**
 * CORS headers for local Angular development
 */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Webhook-Secret',
  'Access-Control-Max-Age': '86400',
};

/**
 * Add CORS headers to a response
 */
function withCors(response: Response): Response {
  const newHeaders = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    newHeaders.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders,
  });
}

/**
 * Handle CORS preflight requests
 */
function handleOptions(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

/**
 * JSON response helper
 */
function jsonResponse(data: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Verify the webhook secret for protected endpoints
 * Returns null if valid, or an error Response if invalid
 */
function verifySecret(request: Request, secret?: string): Response | null {
  // If no secret is configured, reject the request (require secret in production)
  if (!secret) {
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
  const secretBytes = new TextEncoder().encode(secret);
  const providedBytes = new TextEncoder().encode(providedSecret);

  if (secretBytes.length !== providedBytes.length) {
    return jsonResponse(
      {
        error: 'Forbidden',
        details: 'Invalid secret',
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
        details: 'Invalid secret',
      },
      403
    );
  }

  return null;
}

/**
 * Extract ID from path pattern like /api/feedback/:id or /admin/enrich/:id
 */
function extractPathId(pathname: string, prefix: string): string | null {
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const rest = pathname.slice(prefix.length);
  // Ensure it's just an ID (no further slashes)
  if (rest.includes('/')) {
    return null;
  }
  return rest || null;
}

export default {
  /**
   * HTTP fetch handler
   */
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // Handle CORS preflight for /api/* and /admin/* routes
    if (request.method === 'OPTIONS' && (pathname.startsWith('/api/') || pathname.startsWith('/admin/'))) {
      return handleOptions();
    }

    // API routes
    if (pathname.startsWith('/api/')) {
      let response: Response;

      // Health check endpoint
      if (pathname === '/api/health') {
        if (request.method !== 'GET') {
          response = jsonResponse({ error: 'Method Not Allowed' }, 405);
        } else {
          response = jsonResponse({
            ok: true,
            service: 'feedback-app',
            timestamp: new Date().toISOString(),
          });
        }
        return withCors(response);
      }

      // Ingest endpoint
      if (pathname === '/api/ingest') {
        response = await handleIngest(request, env);
        return withCors(response);
      }

      // Feedback list endpoint (exact match)
      if (pathname === '/api/feedback') {
        response = await handleFeedbackList(request, env);
        return withCors(response);
      }

      // Feedback by ID endpoint
      const feedbackId = extractPathId(pathname, '/api/feedback/');
      if (feedbackId) {
        response = await handleFeedbackById(request, env, feedbackId);
        return withCors(response);
      }

      // Stats endpoints
      if (pathname === '/api/stats/themes') {
        response = await handleThemeStats(request, env);
        return withCors(response);
      }

      if (pathname === '/api/stats/product-areas') {
        response = await handleProductAreaStats(request, env);
        return withCors(response);
      }

      // Unknown API route
      response = jsonResponse({ error: 'Not Found' }, 404);
      return withCors(response);
    }

    // Admin routes (protected by WEBHOOK_SECRET)
    if (pathname.startsWith('/admin/')) {
      // Verify secret for all admin routes
      const authError = verifySecret(request, env.WEBHOOK_SECRET);
      if (authError) {
        return withCors(authError);
      }

      let response: Response;

      // Enrich pending items
      if (pathname === '/admin/enrich-pending') {
        response = await handleEnrichPending(request, env);
        return withCors(response);
      }

      // Enrich single item by ID
      const enrichId = extractPathId(pathname, '/admin/enrich/');
      if (enrichId) {
        response = await handleEnrichSingle(request, env, enrichId);
        return withCors(response);
      }

      // Reprocess single item by ID
      const reprocessId = extractPathId(pathname, '/admin/reprocess/');
      if (reprocessId) {
        response = await handleReprocess(request, env, reprocessId);
        return withCors(response);
      }

      // Unknown admin route
      response = jsonResponse({ error: 'Not Found' }, 404);
      return withCors(response);
    }

    // Everything else: serve Angular static assets (SPA)
    return env.ASSETS.fetch(request);
  },

  /**
   * Queue consumer handler
   * Processes enrichment messages asynchronously using Workers AI
   */
  async queue(
    batch: MessageBatch<EnrichmentQueueMessage>,
    env: Env
  ): Promise<void> {
    await handleQueueBatch(batch, env);
  },
};
