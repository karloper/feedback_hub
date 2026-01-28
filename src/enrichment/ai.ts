/**
 * Workers AI enrichment module
 * Uses instruction-tuned LLM for feedback analysis
 */

import type {
  EnrichmentInput,
  EnrichmentResult,
  Sentiment,
  Urgency,
  Category,
} from './types';

/**
 * Valid enum values for validation
 */
const VALID_SENTIMENTS: Sentiment[] = ['positive', 'neutral', 'negative'];
const VALID_URGENCIES: Urgency[] = ['low', 'medium', 'high'];
const VALID_CATEGORIES: Category[] = [
  'bug',
  'feature_request',
  'docs',
  'performance',
  'pricing',
  'other',
];

/**
 * Build the system prompt for the LLM
 */
function buildSystemPrompt(): string {
  return `You are an expert product feedback analyst for Cloudflare Workers. Your job is to analyze user feedback and extract structured insights.

You MUST respond with ONLY valid JSON (no markdown, no explanation, no extra text).

The JSON must have exactly these fields:
- "summary": string - A concise one-sentence summary of the feedback (max 150 chars)
- "sentiment": string - Must be exactly one of: "positive", "neutral", "negative"
- "urgency": string - Must be exactly one of: "low", "medium", "high"
- "category": string - Must be exactly one of: "bug", "feature_request", "docs", "performance", "pricing", "other"
- "product_area": string - A short label for the product area (e.g., "workers-runtime", "d1-database", "wrangler", "dashboard", "billing", "auth", "logs", "deployment")
- "theme": string - A short theme label grouping similar feedback (e.g., "cold-start-latency", "error-messages", "secrets-management")
- "confidence": number - Your confidence in this analysis from 0.0 to 1.0

Guidelines:
- sentiment: "negative" for complaints/bugs/frustration, "positive" for praise/appreciation, "neutral" for questions/suggestions without strong emotion
- urgency: "high" for production issues, blockers, urgent requests; "medium" for important but not critical; "low" for nice-to-haves
- category: "bug" for errors/broken things, "feature_request" for new capabilities, "docs" for documentation issues, "performance" for speed/latency, "pricing" for cost concerns
- product_area: identify the specific Cloudflare product or feature mentioned
- theme: create a descriptive kebab-case label that groups similar feedback`;
}

/**
 * Build the user prompt with feedback content
 */
function buildUserPrompt(input: EnrichmentInput): string {
  const metadataStr = Object.keys(input.metadata).length > 0
    ? `\nMetadata: ${JSON.stringify(input.metadata)}`
    : '';

  return `Analyze this feedback and respond with JSON only:

Source: ${input.source}
Author: ${input.author || 'anonymous'}${metadataStr}

Feedback:
"""
${input.content}
"""`;
}

/**
 * Validation error for AI response
 */
export class AIValidationError extends Error {
  constructor(
    message: string,
    public readonly rawResponse: string,
    public readonly validationDetails: string[]
  ) {
    super(message);
    this.name = 'AIValidationError';
  }
}

/**
 * Validate the AI response has correct types and enum values
 */
function validateEnrichmentResponse(
  response: unknown,
  rawText: string
): EnrichmentResult {
  const errors: string[] = [];

  if (typeof response !== 'object' || response === null) {
    throw new AIValidationError(
      'AI response is not an object',
      rawText,
      ['Expected JSON object, got: ' + typeof response]
    );
  }

  const obj = response as Record<string, unknown>;

  // Validate summary
  if (typeof obj.summary !== 'string') {
    errors.push(`summary must be a string, got ${typeof obj.summary}`);
  } else if (obj.summary.length === 0) {
    errors.push('summary cannot be empty');
  } else if (obj.summary.length > 500) {
    errors.push(`summary too long: ${obj.summary.length} chars (max 500)`);
  }

  // Validate sentiment
  if (!VALID_SENTIMENTS.includes(obj.sentiment as Sentiment)) {
    errors.push(
      `sentiment must be one of [${VALID_SENTIMENTS.join(', ')}], got: ${obj.sentiment}`
    );
  }

  // Validate urgency
  if (!VALID_URGENCIES.includes(obj.urgency as Urgency)) {
    errors.push(
      `urgency must be one of [${VALID_URGENCIES.join(', ')}], got: ${obj.urgency}`
    );
  }

  // Validate category
  if (!VALID_CATEGORIES.includes(obj.category as Category)) {
    errors.push(
      `category must be one of [${VALID_CATEGORIES.join(', ')}], got: ${obj.category}`
    );
  }

  // Validate product_area
  if (typeof obj.product_area !== 'string') {
    errors.push(`product_area must be a string, got ${typeof obj.product_area}`);
  } else if (obj.product_area.length === 0) {
    errors.push('product_area cannot be empty');
  } else if (obj.product_area.length > 100) {
    errors.push(`product_area too long: ${obj.product_area.length} chars (max 100)`);
  }

  // Validate theme
  if (typeof obj.theme !== 'string') {
    errors.push(`theme must be a string, got ${typeof obj.theme}`);
  } else if (obj.theme.length === 0) {
    errors.push('theme cannot be empty');
  } else if (obj.theme.length > 100) {
    errors.push(`theme too long: ${obj.theme.length} chars (max 100)`);
  }

  // Validate confidence
  if (typeof obj.confidence !== 'number') {
    errors.push(`confidence must be a number, got ${typeof obj.confidence}`);
  } else if (obj.confidence < 0 || obj.confidence > 1) {
    errors.push(`confidence must be between 0 and 1, got ${obj.confidence}`);
  }

  if (errors.length > 0) {
    throw new AIValidationError(
      `AI response validation failed: ${errors.length} error(s)`,
      rawText,
      errors
    );
  }

  return {
    summary: (obj.summary as string).trim(),
    sentiment: obj.sentiment as Sentiment,
    urgency: obj.urgency as Urgency,
    category: obj.category as Category,
    product_area: (obj.product_area as string).trim(),
    theme: (obj.theme as string).trim(),
    confidence: Math.round((obj.confidence as number) * 100) / 100, // Round to 2 decimals
  };
}

/**
 * Extract JSON from AI response text
 * Handles cases where LLM wraps JSON in markdown code blocks
 */
function extractJSON(text: string): unknown {
  let cleanText = text.trim();

  // Remove markdown code blocks if present
  if (cleanText.startsWith('```json')) {
    cleanText = cleanText.slice(7);
  } else if (cleanText.startsWith('```')) {
    cleanText = cleanText.slice(3);
  }

  if (cleanText.endsWith('```')) {
    cleanText = cleanText.slice(0, -3);
  }

  cleanText = cleanText.trim();

  return JSON.parse(cleanText);
}

/**
 * AI binding type (from Workers AI)
 */
export interface AIBinding {
  run(
    model: string,
    options: {
      messages: Array<{ role: string; content: string }>;
      max_tokens?: number;
      temperature?: number;
    }
  ): Promise<{ response?: string }>;
}

/**
 * Enrich feedback using Workers AI
 */
export async function enrichWithAI(
  ai: AIBinding,
  input: EnrichmentInput
): Promise<EnrichmentResult> {
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(input);

  // Call Workers AI with instruction-tuned model
  const response = await ai.run('@cf/meta/llama-3.1-8b-instruct', {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    max_tokens: 500,
    temperature: 0.1, // Low temperature for consistent structured output
  });

  const rawText = response.response || '';

  if (!rawText) {
    throw new AIValidationError(
      'AI returned empty response',
      '',
      ['No response text from AI model']
    );
  }

  // Parse and validate the response
  let parsed: unknown;
  try {
    parsed = extractJSON(rawText);
  } catch (parseError) {
    throw new AIValidationError(
      'Failed to parse AI response as JSON',
      rawText,
      [parseError instanceof Error ? parseError.message : 'JSON parse error']
    );
  }

  return validateEnrichmentResponse(parsed, rawText);
}
