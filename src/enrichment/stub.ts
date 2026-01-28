/**
 * Stub enrichment function using keyword heuristics
 * This replaces Workers AI for local/testing purposes
 */

import type {
  EnrichmentInput,
  EnrichmentResult,
  Sentiment,
  Urgency,
  Category,
} from './types';

/**
 * Keywords for sentiment detection
 */
const POSITIVE_KEYWORDS = [
  'love', 'great', 'awesome', 'excellent', 'amazing', 'fantastic',
  'helpful', 'thanks', 'thank you', 'appreciate', 'perfect', 'works well',
  'impressed', 'brilliant', 'wonderful', 'best', 'happy', 'pleased',
];

const NEGATIVE_KEYWORDS = [
  'bug', 'broken', 'error', 'fail', 'crash', 'issue', 'problem',
  'doesn\'t work', 'not working', 'frustrated', 'annoying', 'terrible',
  'awful', 'worst', 'hate', 'painful', 'stuck', 'confusing', 'difficult',
  'hard to', 'impossible', 'slow', 'latency',
];

/**
 * Keywords for urgency detection
 */
const HIGH_URGENCY_KEYWORDS = [
  'urgent', 'critical', 'blocking', 'blocker', 'asap', 'immediately',
  'production', 'down', 'outage', 'emergency', 'hotfix', 'severe',
  'breaking', 'p0', 'p1', 'high priority', 'showstopper',
];

const MEDIUM_URGENCY_KEYWORDS = [
  'important', 'soon', 'needed', 'waiting', 'affecting', 'impacting',
  'regression', 'workaround', 'p2', 'medium priority',
];

/**
 * Keywords for category detection
 */
const CATEGORY_KEYWORDS: Record<Category, string[]> = {
  bug: [
    'bug', 'error', 'broken', 'crash', 'fail', 'issue', 'not working',
    'unexpected', 'wrong', 'incorrect', 'regression', 'glitch',
  ],
  feature_request: [
    'feature', 'request', 'would be nice', 'could you add', 'suggestion',
    'idea', 'wish', 'want', 'need', 'please add', 'missing', 'should have',
    'any chance', 'roadmap', 'planned',
  ],
  docs: [
    'documentation', 'docs', 'guide', 'tutorial', 'example', 'how to',
    'unclear', 'confusing', 'instructions', 'readme', 'explain',
  ],
  performance: [
    'slow', 'latency', 'performance', 'speed', 'fast', 'timeout',
    'cold start', 'optimization', 'memory', 'cpu', 'lag', 'delay',
  ],
  pricing: [
    'price', 'pricing', 'cost', 'expensive', 'cheap', 'billing',
    'subscription', 'plan', 'tier', 'free', 'paid', 'credits',
  ],
  other: [], // fallback
};

/**
 * Keywords for product area detection
 */
const PRODUCT_AREA_KEYWORDS: Record<string, string[]> = {
  'workers-runtime': [
    'runtime', 'worker', 'script', 'execution', 'handler', 'fetch',
    'module', 'esm', 'commonjs', 'compatibility',
  ],
  'workers-logs': [
    'log', 'logging', 'console', 'trace', 'debug', 'tail', 'output',
  ],
  'workers-deployment': [
    'deploy', 'deployment', 'publish', 'upload', 'wrangler', 'rollback',
    'version', 'release',
  ],
  'workers-secrets': [
    'secret', 'env', 'environment', 'variable', 'config', 'configuration',
    'credential', 'api key', 'token',
  ],
  'd1-database': [
    'd1', 'database', 'sql', 'sqlite', 'query', 'table', 'schema',
  ],
  'kv-storage': [
    'kv', 'key-value', 'storage', 'cache', 'store',
  ],
  'r2-storage': [
    'r2', 'object storage', 'bucket', 'blob', 's3',
  ],
  'queues': [
    'queue', 'message', 'consumer', 'producer', 'async', 'background',
  ],
  'dashboard': [
    'dashboard', 'ui', 'interface', 'panel', 'console', 'web interface',
  ],
  'billing': [
    'billing', 'invoice', 'payment', 'charge', 'subscription',
  ],
  'auth': [
    'auth', 'authentication', 'login', 'session', 'jwt', 'token', 'oauth',
  ],
  'general': [], // fallback
};

/**
 * Count keyword matches in text (case-insensitive)
 */
function countKeywordMatches(text: string, keywords: string[]): number {
  const lowerText = text.toLowerCase();
  return keywords.filter((kw) => lowerText.includes(kw.toLowerCase())).length;
}

/**
 * Find best matching key from keyword map
 */
function findBestMatch<T extends string>(
  text: string,
  keywordMap: Record<T, string[]>,
  defaultKey: T
): T {
  let bestKey = defaultKey;
  let bestCount = 0;

  for (const [key, keywords] of Object.entries(keywordMap) as [T, string[]][]) {
    const count = countKeywordMatches(text, keywords);
    if (count > bestCount) {
      bestCount = count;
      bestKey = key;
    }
  }

  return bestKey;
}

/**
 * Detect sentiment from content
 */
function detectSentiment(content: string): Sentiment {
  const positiveCount = countKeywordMatches(content, POSITIVE_KEYWORDS);
  const negativeCount = countKeywordMatches(content, NEGATIVE_KEYWORDS);

  if (negativeCount > positiveCount + 1) {
    return 'negative';
  }
  if (positiveCount > negativeCount + 1) {
    return 'positive';
  }
  return 'neutral';
}

/**
 * Detect urgency from content and metadata
 */
function detectUrgency(
  content: string,
  metadata: Record<string, unknown>
): Urgency {
  // Check metadata for severity hints
  const severity = metadata.severity as string | undefined;
  if (severity === 'high' || severity === 'critical') {
    return 'high';
  }

  const highCount = countKeywordMatches(content, HIGH_URGENCY_KEYWORDS);
  const mediumCount = countKeywordMatches(content, MEDIUM_URGENCY_KEYWORDS);

  if (highCount > 0) {
    return 'high';
  }
  if (mediumCount > 0) {
    return 'medium';
  }
  return 'low';
}

/**
 * Detect category from content and metadata
 */
function detectCategory(
  content: string,
  metadata: Record<string, unknown>
): Category {
  // Check metadata labels
  const labels = metadata.labels as string[] | undefined;
  if (labels) {
    if (labels.includes('bug')) return 'bug';
    if (labels.includes('feature') || labels.includes('enhancement')) {
      return 'feature_request';
    }
    if (labels.includes('docs') || labels.includes('documentation')) {
      return 'docs';
    }
  }

  return findBestMatch(content, CATEGORY_KEYWORDS, 'other');
}

/**
 * Detect product area from content
 */
function detectProductArea(content: string): string {
  return findBestMatch(content, PRODUCT_AREA_KEYWORDS, 'general');
}

/**
 * Generate a theme (short label) from content
 */
function generateTheme(content: string, category: Category): string {
  const lowerContent = content.toLowerCase();

  // Extract common themes based on patterns
  if (lowerContent.includes('cold start') || lowerContent.includes('cold-start')) {
    return 'cold-start-latency';
  }
  if (lowerContent.includes('log') && (lowerContent.includes('hard') || lowerContent.includes('difficult'))) {
    return 'logging-improvements';
  }
  if (lowerContent.includes('secret') || lowerContent.includes('config')) {
    return 'secrets-management';
  }
  if (lowerContent.includes('deploy') && (lowerContent.includes('fail') || lowerContent.includes('error'))) {
    return 'deployment-reliability';
  }
  if (lowerContent.includes('error') && lowerContent.includes('message')) {
    return 'error-messages-clarity';
  }
  if (lowerContent.includes('documentation') || lowerContent.includes('docs')) {
    return 'documentation-gaps';
  }
  if (lowerContent.includes('debug') || lowerContent.includes('diagnostic')) {
    return 'debugging-tools';
  }
  if (lowerContent.includes('correlation') || lowerContent.includes('request id')) {
    return 'request-tracing';
  }

  // Fallback to category-based theme
  const categoryThemes: Record<Category, string> = {
    bug: 'bug-report',
    feature_request: 'feature-suggestion',
    docs: 'documentation-feedback',
    performance: 'performance-concern',
    pricing: 'pricing-feedback',
    other: 'general-feedback',
  };

  return categoryThemes[category];
}

/**
 * Generate a summary (first sentence or truncated content)
 */
function generateSummary(content: string): string {
  // Remove extra whitespace
  const cleaned = content.replace(/\s+/g, ' ').trim();

  // Try to get first sentence
  const sentenceEnd = cleaned.search(/[.!?]\s/);
  if (sentenceEnd > 0 && sentenceEnd < 150) {
    return cleaned.substring(0, sentenceEnd + 1);
  }

  // Truncate to ~100 chars at word boundary
  if (cleaned.length <= 100) {
    return cleaned;
  }

  const truncated = cleaned.substring(0, 100);
  const lastSpace = truncated.lastIndexOf(' ');
  return (lastSpace > 50 ? truncated.substring(0, lastSpace) : truncated) + '...';
}

/**
 * Calculate confidence score based on keyword match strength
 */
function calculateConfidence(
  content: string,
  category: Category,
  productArea: string
): number {
  // Base confidence
  let confidence = 0.5;

  // Boost for strong category signal
  const categoryMatches = countKeywordMatches(
    content,
    CATEGORY_KEYWORDS[category]
  );
  if (categoryMatches >= 3) {
    confidence += 0.2;
  } else if (categoryMatches >= 1) {
    confidence += 0.1;
  }

  // Boost for product area match
  const areaKeywords = PRODUCT_AREA_KEYWORDS[productArea] || [];
  const areaMatches = countKeywordMatches(content, areaKeywords);
  if (areaMatches >= 2) {
    confidence += 0.15;
  } else if (areaMatches >= 1) {
    confidence += 0.08;
  }

  // Content length bonus (more context = more confidence)
  if (content.length > 200) {
    confidence += 0.1;
  } else if (content.length > 100) {
    confidence += 0.05;
  }

  // Cap at 0.95 (never 100% confident for stub)
  return Math.min(0.95, Math.round(confidence * 100) / 100);
}

/**
 * Stub enrichment function
 * Uses keyword heuristics to generate enrichment fields deterministically
 */
export function enrichStub(input: EnrichmentInput): EnrichmentResult {
  const { content, metadata, source } = input;

  // Combine content with any relevant metadata for analysis
  const analysisText = content;

  const sentiment = detectSentiment(analysisText);
  const urgency = detectUrgency(analysisText, metadata);
  const category = detectCategory(analysisText, metadata);
  const productArea = detectProductArea(analysisText);
  const theme = generateTheme(analysisText, category);
  const summary = generateSummary(content);
  const confidence = calculateConfidence(analysisText, category, productArea);

  return {
    summary,
    sentiment,
    urgency,
    category,
    product_area: productArea,
    theme,
    confidence,
  };
}
