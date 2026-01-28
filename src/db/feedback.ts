/**
 * Database operations for feedback items
 */

import type { FeedbackEventNormalized } from '../types/feedback';
import type { FeedbackItemRow, FeedbackItem, EnrichmentStatus } from './schema';
import { rowToFeedbackItem } from './schema';

// Re-export FeedbackItem type for handlers
export type { FeedbackItem } from './schema';

/**
 * Result of inserting a feedback item
 */
export interface InsertResult {
  id: string;
  dedupe_key: string;
  created: boolean; // true if new, false if existing (dedupe hit)
}

/**
 * Generate a UUID v4
 */
function generateUUID(): string {
  return crypto.randomUUID();
}

/**
 * Insert a feedback item, handling dedupe via ON CONFLICT
 * Returns the item ID and whether it was newly created
 */
export async function insertFeedbackItem(
  db: D1Database,
  event: FeedbackEventNormalized,
  dedupeKey: string
): Promise<InsertResult> {
  const now = new Date().toISOString();
  const id = generateUUID();

  // First, try to find existing item by dedupe_key
  const existing = await db
    .prepare('SELECT id FROM feedback_items WHERE dedupe_key = ?')
    .bind(dedupeKey)
    .first<{ id: string }>();

  if (existing) {
    // Item already exists - return existing ID
    return {
      id: existing.id,
      dedupe_key: dedupeKey,
      created: false,
    };
  }

  // Insert new item
  await db
    .prepare(
      `INSERT INTO feedback_items (
        id, dedupe_key, source, external_id, timestamp, author, content, link,
        metadata_json, synthetic, created_at, updated_at, enrichment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      dedupeKey,
      event.source,
      event.external_id,
      event.timestamp,
      event.author,
      event.content,
      event.link,
      JSON.stringify(event.metadata),
      event.synthetic ? 1 : 0,
      now,
      now,
      'pending' as EnrichmentStatus
    )
    .run();

  return {
    id,
    dedupe_key: dedupeKey,
    created: true,
  };
}

/**
 * Insert multiple feedback items in a batch
 */
export async function insertFeedbackBatch(
  db: D1Database,
  events: FeedbackEventNormalized[],
  dedupeKeys: string[]
): Promise<InsertResult[]> {
  const results: InsertResult[] = [];

  // Process each item (D1 doesn't support true batch upserts with returning)
  for (let i = 0; i < events.length; i++) {
    const result = await insertFeedbackItem(db, events[i], dedupeKeys[i]);
    results.push(result);
  }

  return results;
}

/**
 * Pagination options
 */
export interface PaginationOptions {
  limit: number;
  cursor?: string; // created_at cursor for keyset pagination
}

/**
 * Pagination info in response
 */
export interface PageInfo {
  limit: number;
  has_more: boolean;
  next_cursor: string | null;
  total_count?: number;
}

/**
 * List feedback items with pagination (newest first)
 */
export async function listFeedbackItems(
  db: D1Database,
  options: PaginationOptions
): Promise<{ items: FeedbackItem[]; page: PageInfo }> {
  const { limit, cursor } = options;

  // Fetch one extra to determine if there are more items
  const fetchLimit = limit + 1;

  let rows: FeedbackItemRow[];

  if (cursor) {
    // Keyset pagination: get items older than cursor
    const result = await db
      .prepare(
        `SELECT * FROM feedback_items 
         WHERE created_at < ? 
         ORDER BY created_at DESC 
         LIMIT ?`
      )
      .bind(cursor, fetchLimit)
      .all<FeedbackItemRow>();
    rows = result.results;
  } else {
    // First page
    const result = await db
      .prepare(
        `SELECT * FROM feedback_items 
         ORDER BY created_at DESC 
         LIMIT ?`
      )
      .bind(fetchLimit)
      .all<FeedbackItemRow>();
    rows = result.results;
  }

  // Check if there are more items
  const hasMore = rows.length > limit;
  if (hasMore) {
    rows = rows.slice(0, limit); // Remove the extra item
  }

  // Convert rows to API format
  const items = rows.map(rowToFeedbackItem);

  // Determine next cursor
  const nextCursor = hasMore && items.length > 0
    ? items[items.length - 1].created_at
    : null;

  return {
    items,
    page: {
      limit,
      has_more: hasMore,
      next_cursor: nextCursor,
    },
  };
}

/**
 * Get a single feedback item by ID
 */
export async function getFeedbackItemById(
  db: D1Database,
  id: string
): Promise<FeedbackItem | null> {
  const row = await db
    .prepare('SELECT * FROM feedback_items WHERE id = ?')
    .bind(id)
    .first<FeedbackItemRow>();

  return row ? rowToFeedbackItem(row) : null;
}

/**
 * Get a single feedback item by dedupe_key
 */
export async function getFeedbackItemByDedupeKey(
  db: D1Database,
  dedupeKey: string
): Promise<FeedbackItem | null> {
  const row = await db
    .prepare('SELECT * FROM feedback_items WHERE dedupe_key = ?')
    .bind(dedupeKey)
    .first<FeedbackItemRow>();

  return row ? rowToFeedbackItem(row) : null;
}
