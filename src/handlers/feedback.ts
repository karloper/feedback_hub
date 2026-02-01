import type { ErrorResponse } from '../types/feedback';
import type { FeedbackItem, PageInfo } from '../db/feedback';
import { listFeedbackItems, getFeedbackItemById } from '../db/feedback';

/**
 * Filter options for the API (re-exported for response typing)
 */
export interface FilterOptions {
  source?: string;
  category?: string;
  urgency?: string;
  sentiment?: string;
  theme?: string;
  product_area?: string;
  from?: string;
  to?: string;
  q?: string;
}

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
  filters?: FilterOptions;
}

/**
 * Response shape for GET /api/feedback/:id
 */
export interface FeedbackItemResponse {
  item: FeedbackItem;
}

/**
 * Create a JSON response with proper headers
 */
function jsonResponse(
  data: FeedbackListResponse | FeedbackItemResponse | ErrorResponse,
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
 * Valid enum values for validation
 */
const VALID_CATEGORIES = ['bug', 'feature_request', 'docs', 'performance', 'pricing', 'other'];
const VALID_URGENCIES = ['low', 'medium', 'high'];
const VALID_SENTIMENTS = ['positive', 'neutral', 'negative'];

/**
 * Parse and validate filter parameters
 */
function parseFilters(url: URL): { filters: FilterOptions; error?: string } {
  const filters: FilterOptions = {};

  // Source filter (any string)
  const source = url.searchParams.get('source');
  if (source) {
    filters.source = source;
  }

  // Category filter (enum)
  const category = url.searchParams.get('category');
  if (category) {
    if (!VALID_CATEGORIES.includes(category)) {
      return {
        filters,
        error: `category must be one of: ${VALID_CATEGORIES.join(', ')}`,
      };
    }
    filters.category = category;
  }

  // Urgency filter (enum)
  const urgency = url.searchParams.get('urgency');
  if (urgency) {
    if (!VALID_URGENCIES.includes(urgency)) {
      return {
        filters,
        error: `urgency must be one of: ${VALID_URGENCIES.join(', ')}`,
      };
    }
    filters.urgency = urgency;
  }

  // Sentiment filter (enum)
  const sentiment = url.searchParams.get('sentiment');
  if (sentiment) {
    if (!VALID_SENTIMENTS.includes(sentiment)) {
      return {
        filters,
        error: `sentiment must be one of: ${VALID_SENTIMENTS.join(', ')}`,
      };
    }
    filters.sentiment = sentiment;
  }

  // Theme filter (any string)
  const theme = url.searchParams.get('theme');
  if (theme) {
    filters.theme = theme;
  }

  // Product area filter (any string)
  const product_area = url.searchParams.get('product_area');
  if (product_area) {
    filters.product_area = product_area;
  }

  // Date range filters
  const from = url.searchParams.get('from');
  if (from) {
    const parsed = Date.parse(from);
    if (isNaN(parsed)) {
      return { filters, error: 'from must be a valid ISO 8601 timestamp' };
    }
    filters.from = new Date(parsed).toISOString();
  }

  const to = url.searchParams.get('to');
  if (to) {
    const parsed = Date.parse(to);
    if (isNaN(parsed)) {
      return { filters, error: 'to must be a valid ISO 8601 timestamp' };
    }
    filters.to = new Date(parsed).toISOString();
  }

  // Search query
  const q = url.searchParams.get('q');
  if (q) {
    if (q.length > 200) {
      return { filters, error: 'search query must be 200 characters or less' };
    }
    filters.q = q;
  }

  return { filters };
}

/**
 * Handle GET /api/feedback
 *
 * Query parameters:
 * - limit: number of items per page (default 20, max 100)
 * - cursor: pagination cursor (created_at timestamp)
 * - source: filter by source
 * - category: filter by category (bug, feature_request, docs, performance, pricing, other)
 * - urgency: filter by urgency (low, medium, high)
 * - sentiment: filter by sentiment (positive, neutral, negative)
 * - theme: filter by theme
 * - product_area: filter by product area
 * - from: filter by timestamp >= (ISO 8601)
 * - to: filter by timestamp <= (ISO 8601)
 * - q: search in content and summary
 *
 * Returns:
 * - 200 OK with { items, page, filters }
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

  // Parse filter parameters
  const { filters, error: filterError } = parseFilters(url);
  if (filterError) {
    return jsonResponse(
      {
        error: 'Bad Request',
        details: filterError,
      },
      400
    );
  }

  // Fetch from database
  const result = await listFeedbackItems(env.DB, { limit, cursor, filters });

  // Include active filters in response
  const hasFilters = Object.keys(filters).length > 0;

  return jsonResponse(
    {
      items: result.items,
      page: result.page,
      ...(hasFilters && { filters }),
    },
    200
  );
}

/**
 * Handle GET /api/feedback/:id
 *
 * Returns a single feedback item by ID
 */
export async function handleFeedbackById(
  request: Request,
  env: FeedbackEnv,
  id: string
): Promise<Response> {
  // Method check
  if (request.method !== 'GET') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use GET to retrieve a feedback item',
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

  const item = await getFeedbackItemById(env.DB, id);

  if (!item) {
    return jsonResponse(
      {
        error: 'Not Found',
        details: `Feedback item with ID "${id}" not found`,
      },
      404
    );
  }

  return jsonResponse({ item }, 200);
}
