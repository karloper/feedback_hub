/**
 * Feedback item types matching the Worker API
 */

export type Sentiment = 'positive' | 'neutral' | 'negative';
export type Urgency = 'low' | 'medium' | 'high';
export type Category = 'bug' | 'feature_request' | 'docs' | 'performance' | 'pricing' | 'other';
export type EnrichmentStatus = 'pending' | 'processing' | 'complete' | 'error';

/**
 * Feedback item from the API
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
  // Enrichment fields
  summary: string | null;
  sentiment: Sentiment | null;
  urgency: Urgency | null;
  category: Category | null;
  product_area: string | null;
  theme: string | null;
  confidence: number | null;
  enrichment_error: string | null;
  enriched_at: string | null;
}

/**
 * Pagination info
 */
export interface PageInfo {
  limit: number;
  has_more: boolean;
  next_cursor: string | null;
}

/**
 * Filter options for the feedback list
 */
export interface FeedbackFilters {
  source?: string;
  category?: Category;
  urgency?: Urgency;
  sentiment?: Sentiment;
  theme?: string;
  product_area?: string;
  from?: string;
  to?: string;
  q?: string;
}

/**
 * Response from GET /api/feedback
 */
export interface FeedbackListResponse {
  items: FeedbackItem[];
  page: PageInfo;
  filters?: FeedbackFilters;
}

/**
 * Response from GET /api/feedback/:id
 */
export interface FeedbackItemResponse {
  item: FeedbackItem;
}

/**
 * Grouped stat item
 */
export interface GroupedStat {
  value: string;
  count: number;
  top_example_ids: string[];
}

/**
 * Response from stats endpoints
 */
export interface StatsResponse {
  stats: GroupedStat[];
  filters: {
    from?: string;
    to?: string;
  };
  total_items: number;
}

/**
 * Error response from API
 */
export interface ApiError {
  error: string;
  details?: string | unknown[];
}

/**
 * Available sources for filter dropdown
 */
export const SOURCES = [
  'discord',
  'github',
  'x',
  'email',
  'support_ticket',
  'slack',
  'api',
] as const;

/**
 * Available categories for filter dropdown
 */
export const CATEGORIES: Category[] = [
  'bug',
  'feature_request',
  'docs',
  'performance',
  'pricing',
  'other',
];

/**
 * Available urgency levels for filter dropdown
 */
export const URGENCIES: Urgency[] = ['low', 'medium', 'high'];

/**
 * Available sentiments for filter dropdown
 */
export const SENTIMENTS: Sentiment[] = ['positive', 'neutral', 'negative'];
