-- Migration: Add AI enrichment columns
-- Description: Adds columns for AI-generated insights

-- Summary: one-sentence human-readable recap
ALTER TABLE feedback_items ADD COLUMN summary TEXT;

-- Sentiment: positive / neutral / negative
ALTER TABLE feedback_items ADD COLUMN sentiment TEXT;

-- Urgency: low / medium / high
ALTER TABLE feedback_items ADD COLUMN urgency TEXT;

-- Category: bug / feature_request / docs / performance / pricing / other
ALTER TABLE feedback_items ADD COLUMN category TEXT;

-- Product area: which part of the product (auth, dashboard, billing, etc.)
ALTER TABLE feedback_items ADD COLUMN product_area TEXT;

-- Theme: short label grouping similar feedback
ALTER TABLE feedback_items ADD COLUMN theme TEXT;

-- Confidence: 0.0 to 1.0 score for AI confidence
ALTER TABLE feedback_items ADD COLUMN confidence REAL;

-- Enrichment error message (if status = 'error')
ALTER TABLE feedback_items ADD COLUMN enrichment_error TEXT;

-- Timestamp when enrichment was completed
ALTER TABLE feedback_items ADD COLUMN enriched_at TEXT;
