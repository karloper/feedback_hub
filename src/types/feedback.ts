/**
 * Canonical feedback event shape.
 * Based on the mock dataset format from project_description.md
 */

/**
 * Raw incoming feedback event (before normalization)
 */
export interface FeedbackEventInput {
  /** Source of the feedback (e.g., "discord", "github", "x", "email", "support_ticket") */
  source: string;

  /** Optional external identifier from the source system */
  external_id?: string;

  /** Timestamp of the feedback (ISO 8601 string or parseable date string) */
  timestamp: string;

  /** Author/username of the feedback */
  author?: string;

  /** The actual feedback content/message */
  content: string;

  /** Optional link to the original feedback */
  link?: string | null;

  /** Optional metadata object with source-specific fields */
  metadata?: Record<string, unknown>;

  /** Flag indicating if this is synthetic/mock data */
  synthetic?: boolean;
}

/**
 * Normalized feedback event (after validation and normalization)
 */
export interface FeedbackEventNormalized {
  source: string;
  external_id: string | null;
  timestamp: string; // ISO 8601
  author: string | null;
  content: string;
  link: string | null;
  metadata: Record<string, unknown>;
  synthetic: boolean;
  received_at: string; // ISO 8601 - when we received it
}

/**
 * Single item result from ingest
 */
export interface IngestResultItem {
  id: string;
  dedupe_key: string;
  created: boolean;
}

/**
 * Ingest endpoint response
 */
export interface IngestResponse {
  accepted: number;
  created: number;
  duplicates: number;
  items: IngestResultItem[];
  queued?: number;
  warning?: string;
}

/**
 * Validation error details
 */
export interface ValidationError {
  field: string;
  message: string;
  index?: number; // For batch validation, which item failed
}

/**
 * Error response shape
 */
export interface ErrorResponse {
  error: string;
  details?: ValidationError[] | string;
}
