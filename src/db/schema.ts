/**
 * Database schema types for D1
 */

/**
 * Enrichment status for feedback items
 */
export type EnrichmentStatus = 'pending' | 'processing' | 'complete' | 'error';

/**
 * Feedback item as stored in D1
 */
export interface FeedbackItemRow {
  id: string;
  dedupe_key: string;
  source: string;
  external_id: string | null;
  timestamp: string;
  author: string | null;
  content: string;
  link: string | null;
  metadata_json: string;
  synthetic: number; // SQLite uses 0/1 for boolean
  created_at: string;
  updated_at: string;
  enrichment_status: EnrichmentStatus;
}

/**
 * Feedback item for API responses (parsed metadata)
 */
export interface FeedbackItem {
  id: string;
  dedupe_key: string;
  source: string;
  external_id: string | null;
  timestamp: string;
  author: string | null;
  content: string;
  link: string | null;
  metadata: Record<string, unknown>;
  synthetic: boolean;
  created_at: string;
  updated_at: string;
  enrichment_status: EnrichmentStatus;
}

/**
 * Convert a database row to API response format
 */
export function rowToFeedbackItem(row: FeedbackItemRow): FeedbackItem {
  return {
    id: row.id,
    dedupe_key: row.dedupe_key,
    source: row.source,
    external_id: row.external_id,
    timestamp: row.timestamp,
    author: row.author,
    content: row.content,
    link: row.link,
    metadata: JSON.parse(row.metadata_json || '{}'),
    synthetic: row.synthetic === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
    enrichment_status: row.enrichment_status,
  };
}
