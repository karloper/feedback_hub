/**
 * Feedback Aggregation & Analysis Worker
 *
 * Routes:
 * - GET  /api/health    - Health check
 * - POST /api/ingest    - Webhook endpoint for feedback ingestion
 * - GET  /api/feedback  - List feedback items (paginated)
 * - /admin/*            - Admin routes (placeholder)
 * - /*                  - Angular SPA served via ASSETS binding
 */

import { handleIngest } from './handlers/ingest';
import { handleFeedbackList } from './handlers/feedback';

/**
 * Environment bindings
 */
interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Handle CORS preflight for all /api/* routes
    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return handleOptions();
    }

    // API routes
    if (url.pathname.startsWith('/api/')) {
      let response: Response;

      // Health check endpoint
      if (url.pathname === '/api/health') {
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
      if (url.pathname === '/api/ingest') {
        response = await handleIngest(request, env);
        return withCors(response);
      }

      // Feedback list endpoint
      if (url.pathname === '/api/feedback') {
        response = await handleFeedbackList(request, env);
        return withCors(response);
      }

      // Unknown API route
      response = jsonResponse({ error: 'Not Found' }, 404);
      return withCors(response);
    }

    // Admin routes (placeholder for future)
    if (url.pathname.startsWith('/admin/')) {
      return new Response('Admin route placeholder', { status: 200 });
    }

    // Everything else: serve Angular static assets (SPA)
    return env.ASSETS.fetch(request);
  },
};
