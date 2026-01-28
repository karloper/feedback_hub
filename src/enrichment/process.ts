/**
 * Enrichment processing functions
 */

import type { EnrichmentResult } from './types';
import { enrichWithAI, AIBinding, AIValidationError } from './ai';
import { enrichStub } from './stub';

/**
 * Result of processing enrichment for an item
 */
export interface ProcessEnrichmentResult {
  success: boolean;
  id: string;
  enrichment?: EnrichmentResult;
  error?: string;
  usedFallback?: boolean;
}

/**
 * Environment with AI binding
 */
interface EnrichmentEnv {
  DB: D1Database;
  AI?: AIBinding;
}

/**
 * Process enrichment for a single feedback item
 *
 * 1. Loads item from D1
 * 2. Attempts enrichment via Workers AI
 * 3. Falls back to stub if AI fails (optional)
 * 4. Writes results + sets enrichment_status="complete" (or "error" on failure)
 */
export async function processEnrichment(
  db: D1Database,
  id: string,
  ai?: AIBinding,
  useFallback: boolean = false
): Promise<ProcessEnrichmentResult> {
  try {
    // 1. Load item from D1
    const item = await db
      .prepare(
        `SELECT id, content, metadata_json, source, author, enrichment_status 
         FROM feedback_items WHERE id = ?`
      )
      .bind(id)
      .first<{
        id: string;
        content: string;
        metadata_json: string;
        source: string;
        author: string | null;
        enrichment_status: string;
      }>();

    if (!item) {
      return {
        success: false,
        id,
        error: 'Item not found',
      };
    }

    // Check if already enriched
    if (item.enrichment_status === 'complete') {
      return {
        success: true,
        id,
        error: 'Already enriched',
      };
    }

    // Prepare input
    const metadata = JSON.parse(item.metadata_json || '{}');
    const input = {
      content: item.content,
      metadata,
      source: item.source,
      author: item.author,
    };

    let enrichment: EnrichmentResult;
    let usedFallback = false;
    let aiError: string | undefined;

    // 2. Try AI enrichment first
    if (ai) {
      try {
        enrichment = await enrichWithAI(ai, input);
      } catch (error) {
        // Capture AI error details
        if (error instanceof AIValidationError) {
          aiError = `AI validation failed: ${error.validationDetails.join('; ')}. Raw: ${error.rawResponse.substring(0, 200)}`;
        } else {
          aiError = error instanceof Error ? error.message : 'Unknown AI error';
        }

        // Fall back to stub if enabled
        if (useFallback) {
          console.warn(`AI enrichment failed for ${id}, using fallback: ${aiError}`);
          enrichment = enrichStub(input);
          usedFallback = true;
        } else {
          // No fallback - mark as error
          throw error;
        }
      }
    } else {
      // No AI binding - use stub
      enrichment = enrichStub(input);
      usedFallback = true;
    }

    // 3. Write results to D1
    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE feedback_items SET
          summary = ?,
          sentiment = ?,
          urgency = ?,
          category = ?,
          product_area = ?,
          theme = ?,
          confidence = ?,
          enrichment_status = 'complete',
          enrichment_error = NULL,
          enriched_at = ?,
          updated_at = ?
         WHERE id = ?`
      )
      .bind(
        enrichment.summary,
        enrichment.sentiment,
        enrichment.urgency,
        enrichment.category,
        enrichment.product_area,
        enrichment.theme,
        enrichment.confidence,
        now,
        now,
        id
      )
      .run();

    return {
      success: true,
      id,
      enrichment,
      usedFallback,
    };
  } catch (error) {
    // Build detailed error message
    let errorMessage: string;
    if (error instanceof AIValidationError) {
      errorMessage = `AI validation error: ${error.validationDetails.join('; ')}`;
      // Include truncated raw response for debugging
      if (error.rawResponse) {
        errorMessage += ` | Raw response (truncated): ${error.rawResponse.substring(0, 300)}`;
      }
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
    }

    const now = new Date().toISOString();

    // Mark as error in D1
    try {
      await db
        .prepare(
          `UPDATE feedback_items SET
            enrichment_status = 'error',
            enrichment_error = ?,
            updated_at = ?
           WHERE id = ?`
        )
        .bind(errorMessage.substring(0, 1000), now, id) // Limit error message length
        .run();
    } catch {
      // Ignore update errors
    }

    return {
      success: false,
      id,
      error: errorMessage,
    };
  }
}

/**
 * Process enrichment for multiple pending items
 */
export async function processEnrichmentBatch(
  db: D1Database,
  limit: number,
  ai?: AIBinding,
  useFallback: boolean = false
): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  results: ProcessEnrichmentResult[];
}> {
  // Get oldest pending items
  const pendingItems = await db
    .prepare(
      `SELECT id FROM feedback_items 
       WHERE enrichment_status = 'pending' 
       ORDER BY created_at ASC 
       LIMIT ?`
    )
    .bind(limit)
    .all<{ id: string }>();

  const results: ProcessEnrichmentResult[] = [];

  for (const item of pendingItems.results) {
    const result = await processEnrichment(db, item.id, ai, useFallback);
    results.push(result);
  }

  const succeeded = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;

  return {
    processed: results.length,
    succeeded,
    failed,
    results,
  };
}

/**
 * Reset an item to pending status for reprocessing
 */
export async function resetToPending(
  db: D1Database,
  id: string
): Promise<{ success: boolean; error?: string }> {
  // Check item exists
  const item = await db
    .prepare('SELECT id, enrichment_status FROM feedback_items WHERE id = ?')
    .bind(id)
    .first<{ id: string; enrichment_status: string }>();

  if (!item) {
    return { success: false, error: 'Item not found' };
  }

  // Reset to pending
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE feedback_items SET
        enrichment_status = 'pending',
        enrichment_error = NULL,
        summary = NULL,
        sentiment = NULL,
        urgency = NULL,
        category = NULL,
        product_area = NULL,
        theme = NULL,
        confidence = NULL,
        enriched_at = NULL,
        updated_at = ?
       WHERE id = ?`
    )
    .bind(now, id)
    .run();

  return { success: true };
}
