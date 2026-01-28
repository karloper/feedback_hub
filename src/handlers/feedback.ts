import type { ErrorResponse } from '../types/feedback';
import type { FeedbackItem, PageInfo } from '../db/feedback';
import { listFeedbackItems } from '../db/feedback';

/**
 * Environment interface for the feedback handler
 */
export interface FeedbackEnv {
  DB: D1Database;
}

/**
 * Response shape for GET /api/feedback
 */
export interface FeedbackListResponse {
  items: FeedbackItem[];
  page: PageInfo;
}

/**
 * Create a JSON response with proper headers
 */
function jsonResponse(
  data: FeedbackListResponse | ErrorResponse,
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
 * Default and max pagination limits
 */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Handle GET /api/feedback
 *
 * Query parameters:
 * - limit: number of items per page (default 20, max 100)
 * - cursor: pagination cursor (created_at timestamp)
 *
 * Returns:
 * - 200 OK with { items, page }
 * - 400 Bad Request for invalid parameters
 * - 405 Method Not Allowed for non-GET
 */
export async function handleFeedbackList(
  request: Request,
  env: FeedbackEnv
): Promise<Response> {
  // Method check
  if (request.method !== 'GET') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use GET to list feedback items',
      },
      405
    );
  }

  const url = new URL(request.url);

  // Parse limit parameter
  let limit = DEFAULT_LIMIT;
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
    limit = Math.min(parsed, MAX_LIMIT);
  }

  // Parse cursor parameter
  const cursor = url.searchParams.get('cursor') || undefined;

  // Validate cursor format (should be ISO 8601)
  if (cursor) {
    const parsed = Date.parse(cursor);
    if (isNaN(parsed)) {
      return jsonResponse(
        {
          error: 'Bad Request',
          details: 'cursor must be a valid ISO 8601 timestamp',
        },
        400
      );
    }
  }

  // Fetch from database
  const result = await listFeedbackItems(env.DB, { limit, cursor });

  return jsonResponse(result, 200);
}
