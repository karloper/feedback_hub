/**
 * Queue consumer handler for async enrichment processing
 */

import type { EnrichmentQueueMessage } from '../types/queue';
import type { AIBinding } from '../enrichment/ai';
import { processEnrichment } from '../enrichment/process';

/**
 * Environment interface for queue consumer
 */
export interface QueueEnv {
  DB: D1Database;
  AI?: AIBinding;
}

/**
 * Result of processing a single queue message
 */
interface MessageResult {
  id: string;
  success: boolean;
  error?: string;
  skipped?: boolean;
  usedFallback?: boolean;
}

/**
 * Process a single enrichment queue message
 * Idempotent: if item is already enriched, exits safely
 */
async function processMessage(
  db: D1Database,
  ai: AIBinding | undefined,
  message: EnrichmentQueueMessage
): Promise<MessageResult> {
  const { id } = message;

  try {
    // Check current enrichment status first (idempotency check)
    const item = await db
      .prepare('SELECT enrichment_status FROM feedback_items WHERE id = ?')
      .bind(id)
      .first<{ enrichment_status: string }>();

    if (!item) {
      // Item was deleted - ack the message to remove from queue
      return {
        id,
        success: true,
        skipped: true,
        error: 'Item not found (may have been deleted)',
      };
    }

    // If already complete, skip
    if (item.enrichment_status === 'complete') {
      return {
        id,
        success: true,
        skipped: true,
      };
    }

    // Process enrichment with AI (no fallback in queue - let it retry)
    const result = await processEnrichment(db, id, ai, false);

    return {
      id,
      success: result.success,
      error: result.error,
      usedFallback: result.usedFallback,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return {
      id,
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Queue consumer handler
 * Processes batches of enrichment messages using Workers AI
 */
export async function handleQueueBatch(
  batch: MessageBatch<EnrichmentQueueMessage>,
  env: QueueEnv
): Promise<void> {
  console.log(`Processing queue batch of ${batch.messages.length} messages`);

  for (const message of batch.messages) {
    const result = await processMessage(env.DB, env.AI, message.body);

    if (result.success) {
      // Acknowledge successful processing
      message.ack();

      if (result.skipped) {
        console.log(`Skipped message for item ${result.id}: already processed or not found`);
      } else {
        console.log(`Successfully enriched item ${result.id} (fallback: ${result.usedFallback || false})`);
      }
    } else {
      // Retry on failure (message will be redelivered)
      message.retry();
      console.error(`Failed to enrich item ${result.id}: ${result.error}`);
    }
  }

  console.log(`Completed processing queue batch`);
}
