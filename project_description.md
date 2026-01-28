# Feedback Aggregation & Analysis Prototype (Cloudflare)

## Goal
Build a publicly accessible prototype that aggregates feedback for **Cloudflare Workers** into a single system and turns noisy, unstructured input into actionable product insights. The prototype should help a PM for Cloudflare Workers answer: *What are users asking for? What’s broken? What’s urgent? What themes are emerging?* It achieves this by using a single ingestion pipeline (webhook-compatible), enriching each feedback item with AI-generated signals (summary, sentiment, urgency, etc.), storing everything in a queryable database, and presenting a simple dashboard for filtering, grouping, and prioritization.

## Used Cloudflare Products
- **Cloudflare Workers**
- **Cloudflare Queues**
- **Cloudflare D1**
- **Cloudflare Workers AI**

## Functionality of each Cloudflare product
### Cloudflare Workers
- Hosts the **public dashboard** (UI) and **read APIs** (e.g., list feedback, filter by urgency/category/theme).
- Exposes a **single webhook ingestion endpoint** (e.g., `POST /ingest`) that accepts a canonical feedback event format.
- Also runs the **JSON replay simulator**, which injects mock events by calling the same ingestion logic used by the webhook endpoint.
- Acts as the “glue” layer coordinating queueing, database writes, and AI enrichment.

### Cloudflare Queues
- Decouples **fast ingestion** from **slower processing** (AI enrichment, theme assignment).
- Buffers bursts (from real webhook calls or JSON replay) so the system stays responsive.
- Provides a clean async boundary: ingestion stays quick, enrichment happens reliably in the background.

### Cloudflare D1
- Stores the **source of truth** for the dashboard:
  - raw/canonical feedback items (normalized)
  - AI-enriched fields (summary, sentiment, urgency, etc.)
  - grouping fields used for reporting (theme, product area)
- Enables efficient filtering/sorting for PM workflows (e.g., “high urgency bugs this week”).

### Cloudflare Workers AI
- Extracts structured meaning from text so the dashboard provides real value:
  - `summary`, `sentiment`, `urgency`, `category`, `product_area`, `theme`, `confidence`
- Makes scattered text “queryable” and “groupable” without manual tagging.

## Flow of the application
1) **Feedback input (two ways, same pipeline)**
- **Webhook input:** external systems (or manual testers) can `POST` a feedback event to the webhook endpoint (e.g., `POST /ingest`).
- **Prototype input (JSON replay):** a JSON file contains mock feedback events in the same canonical format; a replay routine reads events from the JSON file and feeds them through the exact same ingestion logic as the webhook.

2) **Ingestion (Workers)**
- Workers validates the event format, normalizes fields, and computes an idempotency/dedupe key.
- Workers writes a minimal canonical feedback record (or placeholder) to **D1** and publishes a message to **Queues**.

3) **Processing (Queue consumer Worker)**
- A consumer Worker receives the queued message.
- It fetches the feedback item from **D1**, calls **Workers AI** to enrich it (summary/sentiment/urgency/category/theme/confidence), then writes the enrichment back to **D1**.

4) **Dashboard (Workers + D1)**
- The dashboard UI calls Worker APIs to query **D1** and display:
  - a unified inbox view
  - filters (source/category/urgency/sentiment/time)
  - grouped views (by theme/product area)
- Items can appear quickly (from the initial D1 insert) and then become more useful once enrichment is written back.

## Implementation details
### AI-generated columns (stored per feedback item)
* `summary` — one-sentence human-readable recap of the feedback  
* `sentiment` — whether the feedback is positive/neutral/negative  
* `urgency` — low/medium/high urgency for triage  
* `category` — bug / feature request / docs / performance / pricing / other  
* `product_area` — which part of the product it relates to (auth, dashboard, billing, etc.)  
* `theme` — a short label that groups similar feedback (e.g., “dashboard slow after update”)  
* `confidence` — how confident the AI is in the labels it assigned (e.g., 0–1 or low/med/high)  


### Mock feedback JSON content (prototype dataset)
```json
[
  {
    "source": "discord",
    "external_id": "discord-2026-01-27-0001",
    "timestamp": "2026-01-27T08:42:15Z",
    "author": "edge_dev_anna",
    "content": "Workers logs are really hard to follow when a request spans multiple async calls. Any chance we could get a built-in request/correlation ID that shows up across console logs + traces? Debugging production issues is painful.",
    "link": "https://discord.com/channels/example/workers-feedback/0001",
    "metadata": {
      "channel": "#workers-feedback",
      "workspace": "demo",
      "region_hint": "EU"
    },
    "synthetic": true
  },
  {
    "source": "github",
    "external_id": "github-issue-7421",
    "timestamp": "2026-01-26T18:10:03Z",
    "author": "mike-infra",
    "content": "Since moving from Node.js compatibility mode to the newer runtime flags, we intermittently get 'Error: The script will never generate a response' on requests that call multiple fetches in parallel. Hard to repro locally. Can we get clearer diagnostics or a way to capture a minimal repro bundle from prod?",
    "link": "https://github.com/example/cloudflare-workers/issues/7421",
    "metadata": {
      "repo": "example/cloudflare-workers",
      "labels": ["bug", "runtime", "diagnostics"],
      "environment": "production"
    },
    "synthetic": true
  },
  {
    "source": "x",
    "external_id": "x-post-1893344556677",
    "timestamp": "2026-01-27T06:55:41Z",
    "author": "@serverless_sam",
    "content": "Love Workers, but cold-start-ish latency spikes still happen for us (esp. after deploy). Any guidance on best practices to avoid tail latency for low-traffic endpoints? #cloudflare #workers",
    "link": "https://x.com/serverless_sam/status/1893344556677",
    "metadata": {
      "tags": ["cloudflare", "workers"],
      "mention": false
    },
    "synthetic": true
  },
  {
    "source": "email",
    "external_id": "email-2026-01-25-2033",
    "timestamp": "2026-01-25T20:33:09Z",
    "author": "nina@startup.example",
    "content": "We onboarded two engineers this week and both got stuck on the same thing: how to securely manage secrets across dev/staging/prod for Workers without accidentally committing values. The docs feel scattered between Wrangler, dashboard settings, and examples. Could you create a single 'Secrets & Config' guide with recommended patterns?",
    "link": null,
    "metadata": {
      "subject": "Workers docs suggestion: secrets/config guide",
      "workspace": "demo"
    },
    "synthetic": true
  },
  {
    "source": "support_ticket",
    "external_id": "support-INC-558201",
    "timestamp": "2026-01-27T09:18:22Z",
    "author": "enterprise-admin-42",
    "content": "Urgent: A deployment to Workers failed with a vague 'upload failed' message in the dashboard. Retrying sometimes works. We need better error details (what step failed, request ID) and a way to roll back quickly from the UI. This is blocking a hotfix.",
    "link": "https://support.example.com/tickets/INC-558201",
    "metadata": {
      "plan": "enterprise",
      "severity": "high",
      "workspace": "demo"
    },
    "synthetic": true
  }
]
