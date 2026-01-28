# Feedback App API Documentation

## How to Run

### Development Mode

```bash
# Install dependencies (if not already done)
npm install

# Apply D1 migrations (first time only)
wrangler d1 migrations apply feedbackdb --local

# Start the worker in development mode
npm run dev
```

The worker will start at `http://localhost:8787`.

### Production Deployment

```bash
# Apply migrations to production D1
wrangler d1 migrations apply feedbackdb --remote

# Deploy the worker
npm run deploy
```

---

## Database Schema

The worker uses Cloudflare D1 with the following schema:

```sql
CREATE TABLE feedback_items (
    id TEXT PRIMARY KEY,              -- UUID
    dedupe_key TEXT NOT NULL UNIQUE,  -- For idempotency
    source TEXT NOT NULL,
    external_id TEXT,
    timestamp TEXT NOT NULL,
    author TEXT,
    content TEXT NOT NULL,
    link TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    synthetic INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    enrichment_status TEXT NOT NULL DEFAULT 'pending',
    -- AI Enrichment columns
    summary TEXT,
    sentiment TEXT,                   -- positive / neutral / negative
    urgency TEXT,                     -- low / medium / high
    category TEXT,                    -- bug / feature_request / docs / performance / pricing / other
    product_area TEXT,
    theme TEXT,
    confidence REAL,                  -- 0.0 to 1.0
    enrichment_error TEXT,
    enriched_at TEXT
);
```

---

## API Endpoints

### Health Check

```
GET /api/health
```

Returns service health status.

**Response:**
```json
{
  "ok": true,
  "service": "feedback-app",
  "timestamp": "2026-01-27T10:00:00.000Z"
}
```

---

### Ingest Feedback

```
POST /api/ingest
```

Webhook endpoint for ingesting feedback events. Accepts both single events and batch arrays. **Idempotent** — re-submitting the same event returns the existing record.

#### Headers

| Header | Required | Description |
|--------|----------|-------------|
| `Content-Type` | Yes | Must be `application/json` |
| `X-Webhook-Secret` | Conditional | Required if `WEBHOOK_SECRET` is configured |

#### Request Body

**Single Event:**
```json
{
  "source": "discord",
  "external_id": "discord-2026-01-27-0001",
  "timestamp": "2026-01-27T08:42:15Z",
  "author": "edge_dev_anna",
  "content": "Workers logs are really hard to follow...",
  "link": "https://discord.com/channels/example/...",
  "metadata": {
    "channel": "#workers-feedback",
    "workspace": "demo"
  },
  "synthetic": true
}
```

**Batch (Array):**
```json
[
  { "source": "discord", "timestamp": "...", "content": "..." },
  { "source": "github", "timestamp": "...", "content": "..." }
]
```

#### Field Reference

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `source` | string | Yes | Source of feedback (e.g., "discord", "github", "x", "email", "support_ticket") |
| `timestamp` | string | Yes | ISO 8601 timestamp or parseable date string |
| `content` | string | Yes | The feedback content/message |
| `external_id` | string | No | External identifier from source system |
| `author` | string | No | Author/username |
| `link` | string | No | URL to original feedback |
| `metadata` | object | No | Source-specific metadata |
| `synthetic` | boolean | No | Flag for mock/test data |

#### Response (202 Accepted)

```json
{
  "accepted": 2,
  "created": 1,
  "duplicates": 1,
  "queued": 1,
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "dedupe_key": "discord:discord-2026-01-27-0001",
      "created": true
    },
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "dedupe_key": "github:issue-123",
      "created": false
    }
  ]
}
```

| Field | Description |
|-------|-------------|
| `accepted` | Total number of items processed |
| `created` | Number of new items inserted |
| `duplicates` | Number of items that already existed (dedupe hit) |
| `queued` | Number of items queued for async enrichment |
| `items[].id` | UUID of the feedback item (new or existing) |
| `items[].dedupe_key` | The computed dedupe key |
| `items[].created` | `true` if new, `false` if existing |

#### Error Responses

| Status | Description |
|--------|-------------|
| 400 | Invalid JSON or validation errors |
| 401 | Missing `X-Webhook-Secret` header (when secret is configured) |
| 403 | Invalid webhook secret |
| 405 | Method not allowed (use POST) |
| 415 | Content-Type must be `application/json` |

---

### List Feedback

```
GET /api/feedback
```

Retrieve feedback items with cursor-based pagination (newest first).

#### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `limit` | integer | 20 | Items per page (max 100) |
| `cursor` | string | - | Pagination cursor (ISO 8601 timestamp) |

#### Response (200 OK)

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "dedupe_key": "discord:discord-2026-01-27-0001",
      "source": "discord",
      "external_id": "discord-2026-01-27-0001",
      "timestamp": "2026-01-27T08:42:15.000Z",
      "author": "edge_dev_anna",
      "content": "Workers logs are really hard to follow...",
      "link": "https://discord.com/channels/example/...",
      "metadata": { "channel": "#workers-feedback" },
      "synthetic": true,
      "created_at": "2026-01-27T10:00:00.000Z",
      "updated_at": "2026-01-27T10:00:00.000Z",
      "enrichment_status": "pending"
    }
  ],
  "page": {
    "limit": 20,
    "has_more": true,
    "next_cursor": "2026-01-27T09:59:00.000Z"
  }
}
```

#### Pagination

To fetch the next page, pass the `next_cursor` value:

```
GET /api/feedback?cursor=2026-01-27T09:59:00.000Z
```

---

### List Feedback (with Filters)

The `GET /api/feedback` endpoint now supports filtering:

#### Filter Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `source` | string | Filter by source (e.g., "discord", "github") |
| `category` | enum | Filter by category: `bug`, `feature_request`, `docs`, `performance`, `pricing`, `other` |
| `urgency` | enum | Filter by urgency: `low`, `medium`, `high` |
| `sentiment` | enum | Filter by sentiment: `positive`, `neutral`, `negative` |
| `from` | ISO 8601 | Filter by timestamp >= |
| `to` | ISO 8601 | Filter by timestamp <= |
| `q` | string | Search in content and summary (max 200 chars) |

#### Example: Filter by Category and Urgency

```
GET /api/feedback?category=bug&urgency=high
```

#### Example: Search with Date Range

```
GET /api/feedback?q=deployment&from=2026-01-01&to=2026-01-31
```

#### Response with Filters

```json
{
  "items": [...],
  "page": { "limit": 20, "has_more": false, "next_cursor": null },
  "filters": { "category": "bug", "urgency": "high" }
}
```

---

### Get Feedback by ID

```
GET /api/feedback/:id
```

Retrieve a single feedback item by its UUID.

#### Response (200 OK)

```json
{
  "item": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "dedupe_key": "discord:discord-2026-01-27-0001",
    "source": "discord",
    "external_id": "discord-2026-01-27-0001",
    "timestamp": "2026-01-27T08:42:15.000Z",
    "author": "edge_dev_anna",
    "content": "Workers logs are really hard to follow...",
    "link": "https://discord.com/channels/example/...",
    "metadata": { "channel": "#workers-feedback" },
    "synthetic": true,
    "created_at": "2026-01-27T10:00:00.000Z",
    "updated_at": "2026-01-27T10:05:00.000Z",
    "enrichment_status": "complete",
    "summary": "Request for built-in correlation ID for debugging async calls.",
    "sentiment": "negative",
    "urgency": "medium",
    "category": "feature_request",
    "product_area": "workers-logs",
    "theme": "request-tracing",
    "confidence": 0.75,
    "enrichment_error": null,
    "enriched_at": "2026-01-27T10:05:00.000Z"
  }
}
```

---

## Stats Endpoints

### Theme Stats

```
GET /api/stats/themes?from=...&to=...&limit=...
```

Returns themes grouped by count with top example IDs.

#### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `from` | ISO 8601 | - | Filter by timestamp >= |
| `to` | ISO 8601 | - | Filter by timestamp <= |
| `limit` | integer | 20 | Max themes to return (max 100) |

#### Response (200 OK)

```json
{
  "stats": [
    {
      "value": "cold-start-latency",
      "count": 12,
      "top_example_ids": ["uuid-1", "uuid-2", "uuid-3"]
    },
    {
      "value": "error-messages-clarity",
      "count": 8,
      "top_example_ids": ["uuid-4", "uuid-5"]
    }
  ],
  "filters": { "from": "2026-01-01T00:00:00.000Z" },
  "total_items": 50
}
```

---

### Product Area Stats

```
GET /api/stats/product-areas?from=...&to=...&limit=...
```

Returns product areas grouped by count with top example IDs.

#### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `from` | ISO 8601 | - | Filter by timestamp >= |
| `to` | ISO 8601 | - | Filter by timestamp <= |
| `limit` | integer | 20 | Max product areas to return (max 100) |

#### Response (200 OK)

```json
{
  "stats": [
    {
      "value": "workers-runtime",
      "count": 15,
      "top_example_ids": ["uuid-1", "uuid-2", "uuid-3"]
    },
    {
      "value": "workers-deployment",
      "count": 10,
      "top_example_ids": ["uuid-4", "uuid-5", "uuid-6"]
    }
  ],
  "filters": {},
  "total_items": 50
}
```

---

## Admin Endpoints

### Enrich Single Item

```
POST /admin/enrich/:id
```

Manually trigger enrichment for a single feedback item.

#### Response (200 OK)

```json
{
  "success": true,
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "enrichment_status": "complete",
  "enrichment": {
    "summary": "Request for built-in correlation ID...",
    "sentiment": "negative",
    "urgency": "medium",
    "category": "feature_request",
    "product_area": "workers-logs",
    "theme": "request-tracing",
    "confidence": 0.75
  }
}
```

---

### Enrich Pending Items

```
POST /admin/enrich-pending?limit=10
```

Process enrichment for the oldest pending items using Workers AI.

#### Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `limit` | integer | 10 | Max items to process (max 100) |
| `fallback` | string | - | If `"true"`, fall back to stub on AI failure |

#### Response (200 OK)

```json
{
  "processed": 5,
  "succeeded": 5,
  "failed": 0,
  "results": [
    { "success": true, "id": "...", "usedFallback": false, "enrichment": {...} },
    { "success": true, "id": "...", "usedFallback": false, "enrichment": {...} }
  ]
}
```

---

### Reprocess Item

```
POST /admin/reprocess/:id
```

Reset an item's enrichment status to `pending` and republish to the queue for reprocessing. Useful for retrying failed enrichments or re-analyzing with updated AI prompts.

#### Response (200 OK)

```json
{
  "success": true,
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "pending",
  "queued": true
}
```

| Field | Description |
|-------|-------------|
| `status` | New enrichment status (`"pending"`) |
| `queued` | Whether the item was republished to the queue |

---

## How to Test

### Prerequisites

```bash
# Apply migrations to local D1
wrangler d1 migrations apply feedbackdb --local

# Start the worker
npm run dev
```

### Test 1: Insert First Event

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d "{\"source\":\"discord\",\"external_id\":\"test-001\",\"timestamp\":\"2026-01-27T10:00:00Z\",\"author\":\"test_user\",\"content\":\"This is a test feedback message.\"}"
```

**Expected Response (202):**
```json
{
  "accepted": 1,
  "created": 1,
  "duplicates": 0,
  "items": [
    {
      "id": "...",
      "dedupe_key": "discord:test-001",
      "created": true
    }
  ]
}
```

### Test 2: Verify Idempotency (Same Event Again)

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d "{\"source\":\"discord\",\"external_id\":\"test-001\",\"timestamp\":\"2026-01-27T10:00:00Z\",\"author\":\"test_user\",\"content\":\"This is a test feedback message.\"}"
```

**Expected Response (202) — Note `created: false` and `duplicates: 1`:**
```json
{
  "accepted": 1,
  "created": 0,
  "duplicates": 1,
  "items": [
    {
      "id": "...",
      "dedupe_key": "discord:test-001",
      "created": false
    }
  ]
}
```

The same `id` is returned, proving no duplicate was created.

### Test 3: Batch Insert

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d "[{\"source\":\"github\",\"external_id\":\"issue-999\",\"timestamp\":\"2026-01-26T14:30:00Z\",\"author\":\"dev_mike\",\"content\":\"Bug report from GitHub.\"},{\"source\":\"email\",\"timestamp\":\"2026-01-25T09:15:00Z\",\"author\":\"nina@example.com\",\"content\":\"Feature request via email.\"}]"
```

**Expected Response (202):**
```json
{
  "accepted": 2,
  "created": 2,
  "duplicates": 0,
  "items": [
    { "id": "...", "dedupe_key": "github:issue-999", "created": true },
    { "id": "...", "dedupe_key": "email:...", "created": true }
  ]
}
```

### Test 4: List Feedback Items

```bash
curl http://localhost:8787/api/feedback
```

**Expected Response (200):**
```json
{
  "items": [
    {
      "id": "...",
      "dedupe_key": "github:issue-999",
      "source": "github",
      "external_id": "issue-999",
      "timestamp": "2026-01-26T14:30:00.000Z",
      "author": "dev_mike",
      "content": "Bug report from GitHub.",
      "link": null,
      "metadata": {},
      "synthetic": false,
      "created_at": "...",
      "updated_at": "...",
      "enrichment_status": "pending"
    },
    ...
  ],
  "page": {
    "limit": 20,
    "has_more": false,
    "next_cursor": null
  }
}
```

### Test 5: List with Pagination

```bash
# Get first 2 items
curl "http://localhost:8787/api/feedback?limit=2"

# Get next page using the cursor from previous response
curl "http://localhost:8787/api/feedback?limit=2&cursor=2026-01-27T09:59:00.000Z"
```

### Test 6: Load 5 Test Events

```bash
curl -X POST http://localhost:8787/api/ingest -H "Content-Type: application/json" -H "X-Webhook-Secret: dev-secret-change-me" -d @data/test-5-events.json
```

---

## Enrichment Testing

### Test 7: List Items (see pending status)

```bash
curl http://localhost:8787/api/feedback
```

Note the `id` of one item and verify `enrichment_status: "pending"`.

### Test 8: Enrich Single Item

Replace `<ID>` with an actual item ID from the previous response:

```bash
curl -X POST http://localhost:8787/admin/enrich/<ID>
```

**Expected Response:**
```json
{
  "success": true,
  "id": "<ID>",
  "enrichment_status": "complete",
  "enrichment": {
    "summary": "...",
    "sentiment": "negative",
    "urgency": "medium",
    "category": "feature_request",
    "product_area": "workers-logs",
    "theme": "request-tracing",
    "confidence": 0.72
  }
}
```

### Test 9: Verify Enrichment via GET by ID

```bash
curl http://localhost:8787/api/feedback/<ID>
```

Verify the response includes populated enrichment fields and `enrichment_status: "complete"`.

### Test 10: Enrich All Pending Items

```bash
curl -X POST "http://localhost:8787/admin/enrich-pending?limit=10"
```

**Expected Response:**
```json
{
  "processed": 4,
  "succeeded": 4,
  "failed": 0,
  "results": [...]
}
```

### Test 11: Verify All Items Enriched

```bash
curl http://localhost:8787/api/feedback
```

All items should now have `enrichment_status: "complete"` with populated `summary`, `sentiment`, `urgency`, `category`, `product_area`, `theme`, and `confidence` fields.

---

## Queue-Based Async Enrichment

### How It Works

1. **On Ingest**: When new feedback items are created via `POST /api/ingest`, they are automatically queued for enrichment
2. **Queue Message**: Each message contains `{ id, queued_at }`
3. **Consumer Processing**: The queue consumer worker processes messages in batches, calling `processEnrichment(id)` for each
4. **Idempotency**: If an item is already enriched (`enrichment_status: "complete"`), the consumer skips it safely
5. **Retries**: Failed enrichments are retried up to 3 times

### Configuration (wrangler.jsonc)

```json
"queues": {
  "producers": [{ "binding": "ENRICHMENT_QUEUE", "queue": "feedback-enrichment" }],
  "consumers": [{ "queue": "feedback-enrichment", "max_batch_size": 10, "max_retries": 3 }]
}
```

### Creating the Queue (First Time)

Before deploying, create the queue:

```bash
wrangler queues create feedback-enrichment
```

### Observing Queue Processing

When you ingest items, the response includes `queued: N` indicating how many were sent to the queue:

```json
{
  "accepted": 5,
  "created": 5,
  "duplicates": 0,
  "queued": 5,
  "items": [...]
}
```

The queue consumer runs automatically and enriches items in the background. Check the Cloudflare dashboard or use `wrangler tail` to see queue processing logs.

### Manual Enrichment Still Available

The admin endpoints still work for manual/debugging purposes:
- `POST /admin/enrich/:id` — Enrich a single item using Workers AI
- `POST /admin/enrich/:id?fallback=true` — Enrich with stub fallback on AI failure
- `POST /admin/enrich-pending?limit=N` — Batch enrich pending items using AI
- `POST /admin/reprocess/:id` — Reset to pending and re-queue

---

## Workers AI Enrichment

### How It Works

The enrichment system uses Workers AI (`@cf/meta/llama-3.1-8b-instruct`) to analyze feedback and extract structured insights:

1. **Prompt Construction**: The system builds a detailed prompt with the feedback content, source, author, and metadata
2. **AI Response**: The LLM returns strict JSON with the required fields
3. **Validation**: Response is validated for correct types and enum values
4. **Error Handling**: Invalid responses are stored with detailed error messages for debugging

### AI Response Format

The AI must return valid JSON with these exact fields:

```json
{
  "summary": "Concise one-sentence summary (max 150 chars)",
  "sentiment": "positive|neutral|negative",
  "urgency": "low|medium|high",
  "category": "bug|feature_request|docs|performance|pricing|other",
  "product_area": "short string (e.g., workers-runtime, d1-database)",
  "theme": "kebab-case-theme-label",
  "confidence": 0.85
}
```

### Error Handling

If AI enrichment fails:
- `enrichment_status` is set to `"error"`
- `enrichment_error` contains detailed error message with:
  - Validation errors (which fields failed)
  - Raw AI response (truncated) for debugging
- Item can be reprocessed via `POST /admin/reprocess/:id`

### Fallback Mode

Add `?fallback=true` to admin endpoints to fall back to keyword-based stub enrichment if AI fails:

```bash
curl -X POST "http://localhost:8787/admin/enrich/<ID>?fallback=true"
```

---

## Authentication (Optional)

### Setting Up the Secret

For **local development**, create a `.dev.vars` file:

```bash
echo 'WEBHOOK_SECRET="my-super-secret-key"' > .dev.vars
```

For **production**, use Wrangler:

```bash
wrangler secret put WEBHOOK_SECRET
# Enter your secret when prompted
```

### Testing with Authentication

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: my-super-secret-key" \
  -d "{\"source\":\"api\",\"timestamp\":\"2026-01-27T12:00:00Z\",\"content\":\"Authenticated submission.\"}"
```

---

## Dedupe Key Strategy

Each event receives a `dedupe_key` for idempotency:

| Condition | Dedupe Key Format | Example |
|-----------|-------------------|---------|
| Has `external_id` | `${source}:${external_id}` | `discord:discord-2026-01-27-0001` |
| No `external_id` | `${source}:${sha256_prefix}` | `email:a1b2c3d4e5f67890` |

The SHA-256 hash is computed from: `source|timestamp|author|content`

This ensures:
- Events with stable IDs are efficiently deduplicated
- Events without IDs use content-based deduplication
- Re-ingesting the same event returns the existing record (no duplicates)
