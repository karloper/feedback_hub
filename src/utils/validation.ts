import type { FeedbackEventInput, ValidationError } from '../types/feedback';

/**
 * Required fields for a feedback event
 */
const REQUIRED_FIELDS = ['source', 'timestamp', 'content'] as const;

/**
 * Known valid sources (for validation hints, not strict enforcement)
 */
export const KNOWN_SOURCES = [
  'discord',
  'github',
  'x',
  'email',
  'support_ticket',
  'slack',
  'zendesk',
  'intercom',
  'api',
  'manual',
] as const;

/**
 * Type guard to check if a value is a non-null object
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Type guard to check if a value is a string
 */
function isString(value: unknown): value is string {
  return typeof value === 'string';
}

/**
 * Validate a single feedback event
 * Returns an array of validation errors (empty if valid)
 */
export function validateFeedbackEvent(
  event: unknown,
  index?: number
): ValidationError[] {
  const errors: ValidationError[] = [];
  const addError = (field: string, message: string) => {
    errors.push({ field, message, ...(index !== undefined && { index }) });
  };

  // Must be an object
  if (!isObject(event)) {
    addError('event', 'Event must be a JSON object');
    return errors;
  }

  // Check required fields
  for (const field of REQUIRED_FIELDS) {
    const value = event[field];
    if (value === undefined || value === null) {
      addError(field, `Missing required field: ${field}`);
    } else if (!isString(value)) {
      addError(field, `Field "${field}" must be a string`);
    } else if (value.trim() === '') {
      addError(field, `Field "${field}" cannot be empty`);
    }
  }

  // Validate source format (non-empty string, already checked above)
  if (isString(event.source) && event.source.trim().length > 100) {
    addError('source', 'Source must be 100 characters or less');
  }

  // Validate timestamp is parseable
  if (isString(event.timestamp) && event.timestamp.trim() !== '') {
    const parsed = Date.parse(event.timestamp);
    if (isNaN(parsed)) {
      addError('timestamp', 'Timestamp must be a valid date string');
    }
  }

  // Validate content length (reasonable limit)
  if (isString(event.content) && event.content.length > 100_000) {
    addError('content', 'Content exceeds maximum length of 100,000 characters');
  }

  // Optional fields validation
  if (event.external_id !== undefined && event.external_id !== null) {
    if (!isString(event.external_id)) {
      addError('external_id', 'external_id must be a string');
    } else if (event.external_id.length > 500) {
      addError('external_id', 'external_id must be 500 characters or less');
    }
  }

  if (event.author !== undefined && event.author !== null) {
    if (!isString(event.author)) {
      addError('author', 'author must be a string');
    } else if (event.author.length > 200) {
      addError('author', 'author must be 200 characters or less');
    }
  }

  if (event.link !== undefined && event.link !== null) {
    if (!isString(event.link)) {
      addError('link', 'link must be a string');
    } else if (event.link.length > 2000) {
      addError('link', 'link must be 2000 characters or less');
    }
  }

  if (event.metadata !== undefined && event.metadata !== null) {
    if (!isObject(event.metadata)) {
      addError('metadata', 'metadata must be an object');
    } else {
      // Ensure metadata is JSON-serializable
      try {
        JSON.stringify(event.metadata);
      } catch {
        addError('metadata', 'metadata must be JSON-serializable');
      }
    }
  }

  if (event.synthetic !== undefined && event.synthetic !== null) {
    if (typeof event.synthetic !== 'boolean') {
      addError('synthetic', 'synthetic must be a boolean');
    }
  }

  return errors;
}

/**
 * Validate a batch of feedback events
 * Returns all validation errors across all events
 */
export function validateFeedbackBatch(
  events: unknown[]
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!Array.isArray(events)) {
    errors.push({ field: 'body', message: 'Expected an array of events' });
    return errors;
  }

  if (events.length === 0) {
    errors.push({ field: 'body', message: 'Empty event array' });
    return errors;
  }

  // Limit batch size for safety
  const MAX_BATCH_SIZE = 1000;
  if (events.length > MAX_BATCH_SIZE) {
    errors.push({
      field: 'body',
      message: `Batch size exceeds maximum of ${MAX_BATCH_SIZE} events`,
    });
    return errors;
  }

  for (let i = 0; i < events.length; i++) {
    const eventErrors = validateFeedbackEvent(events[i], i);
    errors.push(...eventErrors);
  }

  return errors;
}

/**
 * Parse and validate the request body
 * Accepts either a single event or an array of events
 * Returns normalized array of events or validation errors
 */
export function parseAndValidateBody(
  body: unknown
): { events: FeedbackEventInput[]; errors: ValidationError[] } {
  // Normalize to array
  const events = Array.isArray(body) ? body : [body];

  // Validate
  const errors = validateFeedbackBatch(events);

  if (errors.length > 0) {
    return { events: [], errors };
  }

  // Type assertion is safe here because validation passed
  return { events: events as FeedbackEventInput[], errors: [] };
}
