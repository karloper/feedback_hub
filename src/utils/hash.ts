import type { FeedbackEventNormalized } from '../types/feedback';

/**
 * Compute SHA-256 hash of a string using Web Crypto API
 * Returns hex-encoded hash
 */
export async function sha256(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Compute a dedupe key for a feedback event
 *
 * Strategy:
 * - If external_id exists: dedupe_key = `${source}:${external_id}`
 * - Else: dedupe_key = `${source}:sha256(${source}|${timestamp}|${author}|${content})`
 *
 * This ensures:
 * - Events with external_id are efficiently deduplicated by source+id
 * - Events without external_id use content hash for deduplication
 */
export async function computeDedupeKey(
  event: FeedbackEventNormalized
): Promise<string> {
  if (event.external_id) {
    // Use external_id directly for fast deduplication
    return `${event.source}:${event.external_id}`;
  }

  // Hash content-based key for events without external_id
  const hashInput = [
    event.source,
    event.timestamp,
    event.author ?? '',
    event.content,
  ].join('|');

  const hash = await sha256(hashInput);

  // Use first 16 characters of hash (64 bits) for reasonable uniqueness
  return `${event.source}:${hash.substring(0, 16)}`;
}

/**
 * Compute dedupe keys for a batch of events
 */
export async function computeDedupeKeys(
  events: FeedbackEventNormalized[]
): Promise<string[]> {
  return Promise.all(events.map(computeDedupeKey));
}
