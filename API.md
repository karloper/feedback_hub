# Feedback App API Documentation

## How to Run

### Development Mode

```bash
# Install dependencies (if not already done)
npm install

# Start the worker in development mode
npm run dev
```

The worker will start at `http://localhost:8787`.

### Production Deployment

```bash
npm run deploy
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

Webhook endpoint for ingesting feedback events. Accepts both single events and batch arrays.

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
  "accepted": 1,
  "items": [
    {
      "dedupe_key": "discord:discord-2026-01-27-0001",
      "source": "discord",
      "external_id": "discord-2026-01-27-0001",
      "timestamp": "2026-01-27T08:42:15.000Z",
      "received_at": "2026-01-27T10:00:00.000Z"
    }
  ]
}
```

#### Error Responses

| Status | Description |
|--------|-------------|
| 400 | Invalid JSON or validation errors |
| 401 | Missing `X-Webhook-Secret` header (when secret is configured) |
| 403 | Invalid webhook secret |
| 405 | Method not allowed (use POST) |
| 415 | Content-Type must be `application/json` |

---

## How to Test

### Prerequisites

Make sure the worker is running:
```bash
npm run dev
```

### Example 1: Single Event POST

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "source": "discord",
    "external_id": "test-001",
    "timestamp": "2026-01-27T10:00:00Z",
    "author": "test_user",
    "content": "This is a test feedback message about Workers performance.",
    "metadata": {
      "channel": "#feedback"
    }
  }'
```

**Expected Response (202):**
```json
{
  "accepted": 1,
  "items": [
    {
      "dedupe_key": "discord:test-001",
      "source": "discord",
      "external_id": "test-001",
      "timestamp": "2026-01-27T10:00:00.000Z",
      "received_at": "2026-01-27T..."
    }
  ]
}
```

### Example 2: Batch POST (Array)

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d '[
    {
      "source": "github",
      "external_id": "issue-123",
      "timestamp": "2026-01-26T14:30:00Z",
      "author": "dev_mike",
      "content": "Bug: Worker fails intermittently on high traffic."
    },
    {
      "source": "email",
      "timestamp": "2026-01-25T09:15:00Z",
      "author": "nina@example.com",
      "content": "Feature request: better secrets management documentation."
    }
  ]'
```

**Expected Response (202):**
```json
{
  "accepted": 2,
  "items": [
    {
      "dedupe_key": "github:issue-123",
      "source": "github",
      "external_id": "issue-123",
      "timestamp": "2026-01-26T14:30:00.000Z",
      "received_at": "..."
    },
    {
      "dedupe_key": "email:a1b2c3d4e5f67890",
      "source": "email",
      "external_id": null,
      "timestamp": "2026-01-25T09:15:00.000Z",
      "received_at": "..."
    }
  ]
}
```

### Example 3: With Webhook Secret (Authentication)

#### Setting Up the Secret

For **local development**, create a `.dev.vars` file in the project root:

```bash
echo 'WEBHOOK_SECRET="my-super-secret-key"' > .dev.vars
```

For **production**, use Wrangler to set the secret:

```bash
wrangler secret put WEBHOOK_SECRET
# Enter your secret when prompted
```

#### Testing with Authentication

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: my-super-secret-key" \
  -d '{
    "source": "api",
    "timestamp": "2026-01-27T12:00:00Z",
    "content": "Authenticated feedback submission."
  }'
```

#### Testing Authentication Errors

**Missing secret header (401):**
```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"source": "test", "timestamp": "2026-01-27T12:00:00Z", "content": "test"}'
```

**Invalid secret (403):**
```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: wrong-secret" \
  -d '{"source": "test", "timestamp": "2026-01-27T12:00:00Z", "content": "test"}'
```

### Example 4: Validation Error

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"source": "test"}'
```

**Expected Response (400):**
```json
{
  "error": "Validation Failed",
  "details": [
    { "field": "timestamp", "message": "Missing required field: timestamp", "index": 0 },
    { "field": "content", "message": "Missing required field: content", "index": 0 }
  ]
}
```

### Example 5: Load Mock Data from File

To ingest the mock feedback data:

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d @data/mock-feedback.json
```

---

## Dedupe Key Strategy

Each event receives a `dedupe_key` for idempotency:

- **With `external_id`:** `${source}:${external_id}`  
  Example: `discord:discord-2026-01-27-0001`

- **Without `external_id`:** `${source}:${sha256_hash_prefix}`  
  Hash is computed from: `source|timestamp|author|content`  
  Example: `email:a1b2c3d4e5f67890`

This allows:
- Fast deduplication for events with stable IDs
- Content-based deduplication for events without IDs
