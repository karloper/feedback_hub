-- Migration: Create feedback_items table
-- Description: Stores feedback events with AI enrichment status

CREATE TABLE IF NOT EXISTS feedback_items (
    -- Primary key: UUID string
    id TEXT PRIMARY KEY,
    
    -- Dedupe key for idempotency (unique constraint)
    dedupe_key TEXT NOT NULL UNIQUE,
    
    -- Core feedback fields (from canonical event format)
    source TEXT NOT NULL,
    external_id TEXT,
    timestamp TEXT NOT NULL,
    author TEXT,
    content TEXT NOT NULL,
    link TEXT,
    
    -- Metadata stored as JSON string
    metadata_json TEXT NOT NULL DEFAULT '{}',
    
    -- Flag for synthetic/mock data
    synthetic INTEGER NOT NULL DEFAULT 0,
    
    -- Timestamps
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    
    -- AI enrichment status: 'pending' | 'processing' | 'complete' | 'error'
    enrichment_status TEXT NOT NULL DEFAULT 'pending'
);

-- Index for efficient querying by source
CREATE INDEX IF NOT EXISTS idx_feedback_items_source ON feedback_items(source);

-- Index for timestamp-based queries (newest first)
CREATE INDEX IF NOT EXISTS idx_feedback_items_timestamp ON feedback_items(timestamp DESC);

-- Index for enrichment processing
CREATE INDEX IF NOT EXISTS idx_feedback_items_enrichment_status ON feedback_items(enrichment_status);

-- Index for created_at (for pagination)
CREATE INDEX IF NOT EXISTS idx_feedback_items_created_at ON feedback_items(created_at DESC);
