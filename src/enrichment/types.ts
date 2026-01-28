/**
 * Types for AI enrichment
 */

/**
 * Sentiment classification
 */
export type Sentiment = 'positive' | 'neutral' | 'negative';

/**
 * Urgency level
 */
export type Urgency = 'low' | 'medium' | 'high';

/**
 * Feedback category
 */
export type Category =
  | 'bug'
  | 'feature_request'
  | 'docs'
  | 'performance'
  | 'pricing'
  | 'other';

/**
 * Enrichment result from AI (or stub)
 */
export interface EnrichmentResult {
  summary: string;
  sentiment: Sentiment;
  urgency: Urgency;
  category: Category;
  product_area: string;
  theme: string;
  confidence: number;
}

/**
 * Input for enrichment function
 */
export interface EnrichmentInput {
  content: string;
  metadata: Record<string, unknown>;
  source: string;
  author: string | null;
}
