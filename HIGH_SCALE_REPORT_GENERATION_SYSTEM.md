# High-Scale Report Generation System

This project is a backend system for **asynchronous report generation** (Excel/PDF-ready pipeline; current implementation focuses on **Excel/XLSX**) designed to remain correct and stable under **heavy concurrent load**.

It supports **role-based access** (Admin/HR/Finance/SDE), **job lifecycle tracking**, **idempotency**, **worker retries**, and **durable storage** in S3-compatible object storage.

---

## How the platform meets the requirements (narrative)

The following sections describe **what the system does** and **why** it satisfies the problem statement, functional expectations, and non-functional expectations. They are written for readers who need a clear mental model rather than a file-by-file map.

### Accepting requests and returning a job identifier

Clients submit a report generation request through the authenticated reports API. The payload identifies which **report template** to use, which **business entity** the report is for (for example an employee or a team), and whether the run is **live** or **periodic**, together with the fields those modes require.

The API responds with **HTTP 202 Accepted** and a **job identifier**. That response is intentional: the server is not promising that the file exists yet; it is confirming that the request was accepted and recorded. The client should treat the job id as the handle for all follow-up operations.

### Asynchronous processing with background workers

Report generation is deliberately **not** executed on the HTTP thread that accepted the request. Instead, the API persists a **job row** in the database in a **queued** state and publishes a small message to a **durable RabbitMQ queue**. One or more **worker processes** consume that queue, perform the heavy work (building a spreadsheet, querying Postgres for domain data, uploading the artifact to object storage), and then transition the job to **done** or **failed**.

This split is the core scalability pattern: the API can remain responsive under spikes because it mostly performs fast validation, persistence, and enqueueing, while workers scale independently according to capacity.

### Stability and predictability under sudden spikes

When many requests arrive in a short window, three mechanisms work together.

First, the **message queue** absorbs the burst. Requests become durable messages rather than unbounded threads inside the API process.

Second, **idempotency** prevents pathological growth of the job table when many callers submit logically identical work (for example the same template, entity, and freshness inputs). A deterministic checksum is computed for each logical request. If a matching job already exists, the API returns that existing job instead of inserting another row. A database-level uniqueness constraint on the checksum prevents duplicate rows even under races.

Third, workers use **controlled concurrency** (RabbitMQ consumer prefetch) so that a single worker process does not accept an unbounded number of unacknowledged messages at once. Throughput can be tuned without rewriting application logic.

### Correctness under concurrency, reordering, and timing

The **database** is the source of truth for job state. When a worker begins processing, it attempts an **optimistic transition** from **queued** to **processing** using a conditional update: only one worker can win for a given job id. If two messages were somehow duplicated, or two workers raced, the loser observes that the job is no longer queued and exits without corrupting state.

Because job creation is idempotent and processing is guarded, the system does not depend on messages arriving in a particular order. Late, duplicate, or retried messages converge on the same persisted job record.

### Worker crashes, restarts, and stuck states

If a worker dies after taking a job but before finishing, the job can remain in **processing**. A periodic **recovery** pass identifies jobs that have been processing “too long,” resets them to **queued**, and re-publishes work to the main queue. That prevents the system from freezing indefinitely in a half-finished state.

This recovery is designed to be safe in the presence of occasional slow jobs: the threshold is a configuration trade-off between aggressive recovery and false positives.

### Retries and transient failures

When generation fails for a **transient** reason (database blip, storage timeout, and similar), the worker can **schedule a retry** instead of immediately failing the job. Retries increment a **retry counter** stored on the job row, move the job back to **queued**, and publish the work to a **delayed retry queue** implemented with RabbitMQ TTL and dead-letter routing back to the main queue. This yields exponential-style backoff using multiple delay steps.

If retries are exhausted, the job is marked **failed** with a truncated error message, and the message can be rejected to a **dead-letter** path so operators can inspect poison or persistently failing payloads.

Retries are tied to the **same job id** throughout. The system does not create a brand-new logical job for each retry attempt, which avoids duplicate artifacts and inconsistent histories.

### Functional lifecycle: status and download

Clients poll (or subscribe, if integrated) for job status. The status endpoint returns the current lifecycle state plus artifact metadata when complete. The download endpoint returns a **time-limited presigned URL** for the object in S3-compatible storage when the job is done and the object exists.

If the database references an object that no longer exists in storage (common after wiping a local object store), the download endpoint returns a clear **conflict-style** response explaining that the file is missing and that the report should be regenerated, rather than issuing a broken URL.

An optional enhancement writes a **download audit row** to DynamoDB (table **HSRGP**) so operators can inspect who obtained a download link and when. That write is best-effort and must not block the download response.

### Horizontal scalability and deployment shape

The architecture supports horizontal scaling by construction: **multiple API instances** can sit behind a load balancer as long as they share the same Postgres, Redis, RabbitMQ, and object storage. **Multiple worker instances** can run in parallel because they compete fairly for messages from the same queue and coordinate through the database row state.

What the repository does not include is a specific orchestration manifest for production (Kubernetes, ECS, and so on). That is left to the deployment environment, which is normal for an application repository.

### Correctness without in-process memory

The system does not rely on a single Node.js process memory to remember job outcomes. Durable state lives in **Postgres**; work distribution lives in **RabbitMQ**; optional acceleration and pub/sub notifications live in **Redis** but are treated as **cache and convenience**, not the authoritative record.

### Observability and operational visibility

The API uses structured logging to the console and to rotating log files. Health endpoints expose **liveness** and **readiness** that include dependency checks against the database, Redis, and RabbitMQ, which is valuable during rollouts and incidents.

For human operators, RabbitMQ’s management UI remains the primary place to inspect queue depth, consumer count, and message rates. An authenticated admin endpoint exposes **aggregate counts of jobs by status**, which answers the common question “how backed up are we?” during an incident.

Workers publish lightweight **Redis pub/sub** notifications when job status changes, which the web UI can use for near-real-time updates without polling aggressively.

The platform does **not** currently ship a full metrics stack such as Prometheus or OpenTelemetry. If you need SLO dashboards, latency histograms, and trace spans, that is a natural next layer to add around the same boundaries described here.

### Responsible resource usage

Compute is concentrated in workers, where it belongs. Storage usage is bounded in two ways: idempotent job creation reduces duplicate artifacts for duplicate requests, and object keys follow a **hierarchical prefix layout** (environment, user, role, report type, and date parts) so lifecycle policies, audits, and bulk operations can be applied predictably in S3.

Download URLs are optionally **cached in Redis** for a short time to reduce repeated signing work when the same artifact is downloaded many times.

---

## Goals and non-goals

### Goals
- **Accept report generation requests** and return a **job identifier** immediately.
- **Process reports asynchronously** using background workers.
- **Scale under spikes** (thousands of concurrent requests) while remaining predictable.
- **Correctness under concurrency** (race conditions, retries, out-of-order arrivals).
- **Crash tolerance**: worker restarts do not corrupt job state.
- **No in-process memory required** for correctness.
- **Observability**: logs + status APIs that explain behavior under load.

### Non-goals (current scope)
- Perfect PDF rendering pipeline (XLSX generation is implemented; PDF can be added with the same job model).
- Multi-tenant isolation guarantees beyond RBAC (can be extended).

---

## High-level architecture

### Components
- **API service (Node.js / Express)**
  - Auth (JWT) + RBAC
  - Creates report jobs in Postgres
  - Publishes job messages to RabbitMQ
  - Serves job status and download endpoints
  - Presigns S3 download URLs and writes download audit rows to DynamoDB (LocalStack)

- **Worker service (Node.js)**
  - Consumes job messages from RabbitMQ
  - Loads job + template + entity data from Postgres
  - Generates XLSX via ExcelJS
  - Uploads artifact to S3
  - Updates job status in Postgres + Redis
  - Retries failures using retry queues + DLQ
  - Recovers “stuck” jobs from processing state

- **Postgres**
  - Source of truth for job state (`report_jobs`) and artifacts (`generated_reports`)
  - Stores domain data used in reports (employees, salary history, attendance, leave, etc.)

- **RabbitMQ**
  - Durable queue (`report_jobs`) for asynchronous processing
  - Dead-letter queue + retry queues (delayed retries)

- **Redis**
  - Fast-path idempotency cache (checksum → jobId)
  - Status/file caches for UI polling and speed

- **S3-compatible object storage (LocalStack S3 in dev)**
  - Stores generated report files
  - Download uses presigned URLs

- **DynamoDB (LocalStack DynamoDB in dev)**
  - Stores a “download index/audit” row for each `GET /reports/jobs/:id/download`
  - Enables “see report link in DynamoDB Admin UI”

---

## Data model (core tables)

### `report_jobs`
Tracks lifecycle:
- `queued` → `processing` → `done` OR `failed`
- `checksum` enables idempotency (unique index)
- `locked_by`, `locked_at` used by worker to avoid double-processing

### `generated_reports`
Artifacts:
- `file_url` stored as `s3://<bucket>/<key>`
- `file_format` and `file_size`
- `generated_at` timestamp

---

## API surface (key endpoints)

All routes are under `/api`.

### Auth
- `POST /auth/login` → `{ token, user }`

### Report templates
- `GET /reports/templates` → list active templates

### Create report job (async)
- `POST /reports`
  - Returns **202** with `{ jobId, status: 'queued', ... }`

### Job status
- `GET /reports/jobs/:id`
  - Returns `{ status, file?, errorMessage? }`

### Download (presigned URL)
- `GET /reports/jobs/:id/download`
  - If `done`: returns `{ url, format, size, generatedAt }`
  - If not ready: `409 { error: 'Report not ready', status }`
  - If artifact exists in DB but missing from S3 (e.g., LocalStack recreated): `409 { error: 'Report file missing...', status: 'missing' }`
  - Also writes an audit/index row to DynamoDB table `HSRGP` (best-effort; never blocks download).

---

## Report generation flow (end-to-end)

### 1) Client submits request
- Client sends `POST /api/reports` with template + entity + options.

### 2) API creates or reuses a job (idempotency)
- Compute a **checksum**:
  - **Periodic**: `templateId|entityType|entityId|reportPeriod`
  - **Live**: `templateId|entityType|entityId|dataLastModified`
- Fast path: check Redis `report:checksum:<checksum>` → existing job id.
- DB path: check Postgres by checksum.
- If no existing job: insert new `report_jobs` row with `status='queued'`.
- Publish message to RabbitMQ queue `report_jobs`.

### 3) Worker consumes job and processes
- Worker reads a message `{ jobId }`
- Optimistically transitions job `queued → processing` with an UPDATE guard.
- Loads job + template + data from Postgres.
- Builds XLSX in memory (ExcelJS).
- Uploads to S3 and stores `s3://...` URL in `generated_reports`.
- Updates job `processing → done`.
- Updates Redis caches + publishes status event (if used).

### 4) Client polls status and downloads
- Client polls `GET /reports/jobs/:id`
- Once `done`, call `GET /reports/jobs/:id/download` for presigned URL.

---

## Concurrency and scale controls

### Idempotency / bounded job creation
**Problem:** spikes can cause unbounded job inserts for identical requests.

**Solution: checksum-based idempotency**
- Redis cache: quick lookup
- Postgres lookup: persistent correctness
- Unique index on `report_jobs(checksum)` prevents duplicate inserts under races.

### Worker concurrency
**Problem:** single worker processing one job at a time becomes a bottleneck.

**Solution: RabbitMQ `prefetch`**
- Worker uses configurable prefetch (`WORKER_PREFETCH`) to process multiple jobs concurrently at the I/O level.
- This improves throughput under bursty traffic (e.g., 10k queued jobs), especially when bottlenecks are DB/S3 I/O.

### No reliance on in-process memory
- Job state is persisted in Postgres + Redis caches are best-effort.
- Restarting API/worker does not break correctness.

---

## Failure handling and recovery

### Worker crashes / restarts mid-job
- Job may remain `processing`.
- Worker includes a **stuck-job recovery loop**:
  - Jobs `processing` beyond a window are re-queued (`processing → queued`) and retried.

### Transient infra failures (DB/S3/RabbitMQ)
- Retry queues (`report_jobs_retry_*`) implement delayed retries.
- After max retries, job is marked `failed` and message is routed to DLQ.

### Storage reset (LocalStack recreated)
- DB may reference old `s3://...` keys that no longer exist.
- Download endpoint checks object existence and returns a clear error:
  - “Report file missing in storage (recreate/regenerate report)”

---

## Observability

### Logs

The API service uses a structured logger (Winston) that writes human-readable records to the console and JSON lines to an on-disk log file under a `logs` directory. That gives you both developer-friendly tailing and machine-parseable aggregation if you ship logs to a central system later.

The worker process logs its startup identity, queue subscription, and processing errors to the console, which is appropriate for a long-running background consumer in development and small deployments.

### Health and readiness

A simple liveness endpoint answers whether the HTTP process is up. A separate readiness endpoint performs concurrent checks against Postgres, Redis, and RabbitMQ and returns a degraded status if any dependency is unavailable. That pattern supports orchestrators that need to pause routing traffic during partial outages.

### Operational metrics (lightweight)

Beyond raw logs, an authenticated administrative endpoint returns aggregate counts of report jobs grouped by lifecycle status. During load incidents, that single number set is often enough to decide whether the bottleneck is intake (queued growth), processing (processing stuck), or completion (done versus failed drift).

### Real-time job events (optional clients)

When job status changes, the worker publishes a small JSON event to a Redis pub/sub channel. Frontends or internal services can subscribe to reduce polling pressure and still give users timely feedback.

### Gap: full APM and metrics

The repository does not include Prometheus scrape endpoints, OpenTelemetry exporters, or distributed tracing. If you require those for production SLOs, they should wrap the existing API and worker boundaries without changing the core job model.

### Inspect queues
- RabbitMQ management UI: `http://localhost:15672` (guest/guest in dev)

### Inspect storage
- S3 keys can be listed via `awslocal` / `aws` tools.
- DynamoDB Admin UI shows `HSRGP` (LocalStack):
  - `http://localhost:8001`

---

## Storage layout (S3)

Bucket: `report-storage`

Current key format (dev):

`env=<env>/user_id=<uuid>/role=<role>/report_type=<slug>/year=<yyyy>/month=<mm>/day=<dd>/<file>.xlsx`

This makes browsing and lifecycle management easier and supports future retention policies by prefix.

---

## DynamoDB download index table (HSRGP)

LocalStack DynamoDB table: **`HSRGP`**

Each download call writes an item keyed by:
- **pk**: `USER#<user_id>`
- **sk**: `REPORT#<timestampMs>#<reportTypeSlug>#<reportId>`

Attributes include:
- `role`, `user_id`, `report_type`, `year`, `month`, `day`, `report_id`
- `downloadUrl` (presigned), `s3Url`, `s3Key`, `bucket`, `fileSize`, `generatedAt`

Purpose:
- Provide a simple way to show report links and metadata in a UI (DynamoDB Admin).

---

## Local development: start services

### Start Postgres (and seed)

```powershell
cd "c:\Users\Projects\Report Generation Platform\database"
docker compose up -d
```

### Start API + Redis + RabbitMQ

```powershell
cd "c:\Users\Projects\Report Generation Platform\backend"
docker compose up -d
```

### Start LocalStack (S3 + DynamoDB)

```powershell
docker rm -f localstack
docker run -d --name localstack -p 4566:4566 -e SERVICES=dynamodb,s3 localstack/localstack
```

Create bucket:

```powershell
docker exec localstack awslocal s3 mb s3://report-storage
```

Create DynamoDB table:

```powershell
docker exec localstack awslocal dynamodb create-table `
  --table-name HSRGP `
  --attribute-definitions AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S `
  --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE `
  --billing-mode PAY_PER_REQUEST
```

### Start DynamoDB Admin UI

```powershell
$env:DYNAMO_ENDPOINT="http://localhost:4566"
$env:AWS_REGION="us-east-1"
$env:AWS_ACCESS_KEY_ID="test"
$env:AWS_SECRET_ACCESS_KEY="test"
npx --yes dynamodb-admin
```

Open: `http://localhost:8001`

### Start worker (local)

```powershell
cd "c:\Users\Projects\Report Generation Platform\worker"
npm run dev
```

---

## Load testing (summary)

The system supports burst loads by design:
- **API** remains responsive because it does not generate reports inline; it only enqueues jobs.
- **Queue** absorbs spikes durably (RabbitMQ).
- **Workers** drain the queue at a controlled rate (prefetch + horizontal scaling).

Typical tests:
- “5k requests to create jobs” verifies API stability and queue acceptance.
- “10k full cycle” validates worker throughput and completion rate given the current hardware and configuration.

Limitations depend on:
- Worker CPU for Excel generation
- Postgres capacity for reads/writes under load
- S3 upload bandwidth and latency

---

## Key assumptions
- Report generation is expensive and must be asynchronous.
- Correctness requires persistence (Postgres) and durable queue semantics (RabbitMQ).
- Duplicate requests (same logical input) should not create unbounded duplicate work (checksum/idempotency).
- Failures are expected; recovery mechanisms keep the system converging to a stable state.

