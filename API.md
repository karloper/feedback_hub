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
    enrichment_status TEXT NOT NULL DEFAULT 'pending'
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

### Test 6: Load Mock Data from File

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d @data/mock-feedback.json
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
