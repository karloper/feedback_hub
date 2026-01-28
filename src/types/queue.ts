/**
 * Queue message types for async processing
 */

/**
 * Message payload for enrichment queue
 */
export interface EnrichmentQueueMessage {
  /** Feedback item ID to enrich */
  id: string;
  /** Timestamp when message was created */
  queued_at: string;
}
