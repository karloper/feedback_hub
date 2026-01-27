import type { FeedbackEventInput, FeedbackEventNormalized } from '../types/feedback';

/**
 * Trim a string value, returning null if empty or undefined
 */
function trimOrNull(value: string | undefined | null): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Normalize a timestamp to ISO 8601 format
 * Returns the ISO string or the original string if parsing fails
 */
function normalizeTimestamp(timestamp: string): string {
  const trimmed = timestamp.trim();

  // Try to parse the timestamp
  const parsed = Date.parse(trimmed);

  if (isNaN(parsed)) {
    // If parsing fails, return the original (validation should have caught this)
    return trimmed;
  }

  // Return ISO 8601 format
  return new Date(parsed).toISOString();
}

/**
 * Normalize metadata to ensure it's a valid JSON object
 */
function normalizeMetadata(
  metadata: Record<string, unknown> | undefined | null
): Record<string, unknown> {
  if (metadata === undefined || metadata === null) {
    return {};
  }

  // Deep clone via JSON to ensure it's serializable and remove any non-JSON values
  try {
    return JSON.parse(JSON.stringify(metadata));
  } catch {
    return {};
  }
}

/**
 * Normalize a single feedback event
 */
export function normalizeFeedbackEvent(
  event: FeedbackEventInput
): FeedbackEventNormalized {
  return {
    source: event.source.trim().toLowerCase(),
    external_id: trimOrNull(event.external_id),
    timestamp: normalizeTimestamp(event.timestamp),
    author: trimOrNull(event.author),
    content: event.content.trim(),
    link: trimOrNull(event.link),
    metadata: normalizeMetadata(event.metadata),
    synthetic: event.synthetic === true,
    received_at: new Date().toISOString(),
  };
}

/**
 * Normalize a batch of feedback events
 */
export function normalizeFeedbackBatch(
  events: FeedbackEventInput[]
): FeedbackEventNormalized[] {
  return events.map(normalizeFeedbackEvent);
}
