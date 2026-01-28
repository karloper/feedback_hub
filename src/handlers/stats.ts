/**
 * Stats handlers for grouped dashboard views
 */

import type { ErrorResponse } from '../types/feedback';

/**
 * Environment interface for stats handlers
 */
export interface StatsEnv {
  DB: D1Database;
}

/**
 * Grouped stat item
 */
interface GroupedStat {
  value: string;
  count: number;
  top_example_ids: string[];
}

/**
 * Response for stats endpoints
 */
interface StatsResponse {
  stats: GroupedStat[];
  filters: {
    from?: string;
    to?: string;
  };
  total_items: number;
}

/**
 * Create a JSON response with proper headers
 */
function jsonResponse(
  data: StatsResponse | ErrorResponse,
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
 * Parse date filter parameters
 */
function parseDateFilters(url: URL): { from?: string; to?: string; error?: string } {
  const fromParam = url.searchParams.get('from');
  const toParam = url.searchParams.get('to');

  let from: string | undefined;
  let to: string | undefined;

  if (fromParam) {
    const parsed = Date.parse(fromParam);
    if (isNaN(parsed)) {
      return { error: 'from must be a valid ISO 8601 timestamp' };
    }
    from = new Date(parsed).toISOString();
  }

  if (toParam) {
    const parsed = Date.parse(toParam);
    if (isNaN(parsed)) {
      return { error: 'to must be a valid ISO 8601 timestamp' };
    }
    to = new Date(parsed).toISOString();
  }

  return { from, to };
}

/**
 * Build WHERE clause for date filters
 */
function buildDateWhereClause(from?: string, to?: string): { clause: string; params: string[] } {
  const conditions: string[] = ['enrichment_status = ?'];
  const params: string[] = ['complete'];

  if (from) {
    conditions.push('timestamp >= ?');
    params.push(from);
  }

  if (to) {
    conditions.push('timestamp <= ?');
    params.push(to);
  }

  return {
    clause: conditions.join(' AND '),
    params,
  };
}

/**
 * Handle GET /api/stats/themes
 *
 * Returns themes grouped by count with top example IDs
 *
 * Query parameters:
 * - from: start date filter (ISO 8601)
 * - to: end date filter (ISO 8601)
 * - limit: max number of themes to return (default 20, max 100)
 */
export async function handleThemeStats(
  request: Request,
  env: StatsEnv
): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use GET to retrieve theme stats',
      },
      405
    );
  }

  const url = new URL(request.url);

  // Parse date filters
  const { from, to, error: dateError } = parseDateFilters(url);
  if (dateError) {
    return jsonResponse({ error: 'Bad Request', details: dateError }, 400);
  }

  // Parse limit
  let limit = 20;
  const limitParam = url.searchParams.get('limit');
  if (limitParam) {
    const parsed = parseInt(limitParam, 10);
    if (isNaN(parsed) || parsed < 1) {
      return jsonResponse(
        { error: 'Bad Request', details: 'limit must be a positive integer' },
        400
      );
    }
    limit = Math.min(parsed, 100);
  }

  const { clause, params } = buildDateWhereClause(from, to);

  // Get grouped counts by theme
  const countQuery = `
    SELECT theme, COUNT(*) as count
    FROM feedback_items
    WHERE ${clause} AND theme IS NOT NULL
    GROUP BY theme
    ORDER BY count DESC
    LIMIT ?
  `;

  const countResult = await env.DB
    .prepare(countQuery)
    .bind(...params, limit)
    .all<{ theme: string; count: number }>();

  // Get total count
  const totalQuery = `
    SELECT COUNT(*) as total
    FROM feedback_items
    WHERE ${clause}
  `;
  const totalResult = await env.DB
    .prepare(totalQuery)
    .bind(...params)
    .first<{ total: number }>();

  // For each theme, get top 3 example IDs
  const stats: GroupedStat[] = [];
  for (const row of countResult.results) {
    const examplesQuery = `
      SELECT id FROM feedback_items
      WHERE ${clause} AND theme = ?
      ORDER BY timestamp DESC
      LIMIT 3
    `;
    const examplesResult = await env.DB
      .prepare(examplesQuery)
      .bind(...params, row.theme)
      .all<{ id: string }>();

    stats.push({
      value: row.theme,
      count: row.count,
      top_example_ids: examplesResult.results.map((r) => r.id),
    });
  }

  return jsonResponse(
    {
      stats,
      filters: { from, to },
      total_items: totalResult?.total || 0,
    },
    200
  );
}

/**
 * Handle GET /api/stats/product-areas
 *
 * Returns product areas grouped by count with top example IDs
 *
 * Query parameters:
 * - from: start date filter (ISO 8601)
 * - to: end date filter (ISO 8601)
 * - limit: max number of product areas to return (default 20, max 100)
 */
export async function handleProductAreaStats(
  request: Request,
  env: StatsEnv
): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse(
      {
        error: 'Method Not Allowed',
        details: 'Use GET to retrieve product area stats',
      },
      405
    );
  }

  const url = new URL(request.url);

  // Parse date filters
  const { from, to, error: dateError } = parseDateFilters(url);
  if (dateError) {
    return jsonResponse({ error: 'Bad Request', details: dateError }, 400);
  }

  // Parse limit
  let limit = 20;
  const limitParam = url.searchParams.get('limit');
  if (limitParam) {
    const parsed = parseInt(limitParam, 10);
    if (isNaN(parsed) || parsed < 1) {
      return jsonResponse(
        { error: 'Bad Request', details: 'limit must be a positive integer' },
        400
      );
    }
    limit = Math.min(parsed, 100);
  }

  const { clause, params } = buildDateWhereClause(from, to);

  // Get grouped counts by product_area
  const countQuery = `
    SELECT product_area, COUNT(*) as count
    FROM feedback_items
    WHERE ${clause} AND product_area IS NOT NULL
    GROUP BY product_area
    ORDER BY count DESC
    LIMIT ?
  `;

  const countResult = await env.DB
    .prepare(countQuery)
    .bind(...params, limit)
    .all<{ product_area: string; count: number }>();

  // Get total count
  const totalQuery = `
    SELECT COUNT(*) as total
    FROM feedback_items
    WHERE ${clause}
  `;
  const totalResult = await env.DB
    .prepare(totalQuery)
    .bind(...params)
    .first<{ total: number }>();

  // For each product_area, get top 3 example IDs
  const stats: GroupedStat[] = [];
  for (const row of countResult.results) {
    const examplesQuery = `
      SELECT id FROM feedback_items
      WHERE ${clause} AND product_area = ?
      ORDER BY timestamp DESC
      LIMIT 3
    `;
    const examplesResult = await env.DB
      .prepare(examplesQuery)
      .bind(...params, row.product_area)
      .all<{ id: string }>();

    stats.push({
      value: row.product_area,
      count: row.count,
      top_example_ids: examplesResult.results.map((r) => r.id),
    });
  }

  return jsonResponse(
    {
      stats,
      filters: { from, to },
      total_items: totalResult?.total || 0,
    },
    200
  );
}
