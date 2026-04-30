# System Design: Architecture, Data Flow, and Assumptions

This document describes the **High-Scale Report Generation Platform** as a system design artifact: **who the actors are**, **how data moves**, **what is stored where**, and **what we assume** about the environment and usage. It is written for architects, reviewers, and new engineers joining the project.

A companion document discusses requirements fit, operations, and local setup in more detail.

---

## 1. Purpose and scope

The platform lets authenticated users (and internal flows acting on their behalf) **request reports** built from **templates** and **live data** stored in PostgreSQL. Report materialization is **expensive** and therefore **always asynchronous**: the client receives a **job identifier** immediately and later **polls or listens** until the artifact is ready, then **downloads** it from object storage via a **presigned URL**.

The current implementation generates **Excel (XLSX)** workbooks. The same architecture supports adding PDF or other formats later by extending the worker pipeline while keeping the same job model.

---

## 2. Architectural overview

### 2.1 Logical view

The system is split into **stateless request handling** and **stateful background execution**:

1. **API tier (Node.js, HTTP)**  
   Authenticates callers, authorizes actions, validates inputs, writes **job records** and **checksum-based idempotency**, publishes **work messages** to a queue, and serves **status** and **download** APIs. It does not build spreadsheets on the request path.

2. **Worker tier (Node.js, long-running)**  
   Consumes queue messages, claims work safely in the database, reads domain data, builds the workbook, uploads the file to **S3-compatible storage**, records the **artifact**, updates **job status**, and emits **cache and pub/sub notifications** for responsiveness.

3. **Data and messaging plane**  
   - **PostgreSQL** — authoritative job lifecycle, artifacts, and all business entities used in reports.  
   - **RabbitMQ** — durable work queue, delayed **retry queues**, and a **dead-letter** path for poison or exhausted retries.  
   - **Redis** — optional acceleration (checksum → job id cache, presigned URL cache, status snapshots) and **real-time event fan-out**; not relied upon as the sole source of truth.  
   - **Object storage (S3 API)** — binary artifacts addressed by stable keys under a hierarchical prefix scheme.  
   - **DynamoDB (optional, e.g. LocalStack in dev)** — append/update style **download audit** rows when a presigned download is issued; useful for demos and operator visibility, not required for core correctness.

### 2.2 Physical deployment view

In production you would typically run **multiple API replicas** behind a load balancer and **multiple worker replicas** consuming the **same** queue. All instances share the same Postgres, Redis, RabbitMQ, and bucket. Nothing in the design requires sticky sessions or in-process coordination between API instances.

Orchestration (Kubernetes, ECS, Nomad, etc.) is **outside** this repository; the design only assumes you can run **more than one** API and worker process with shared dependencies.

---

## 3. Major components and responsibilities

### 3.1 API service

- **Authentication and authorization** — JWT-based sessions and role/permission checks so only entitled callers create or view reports.  
- **Job submission** — Validates template id, entity type and id, report mode, and mode-specific fields (e.g. period for periodic runs, data freshness marker for live runs). Persists a job in **queued** state and enqueues a message. Returns **202 Accepted** with a **job id**.  
- **Idempotent submission** — Before inserting, computes a **logical checksum** of the request. If an identical logical request already exists, returns the **existing** job instead of creating duplicates. A unique database constraint on checksum prevents double-insert races.  
- **Status and download** — Reads job + latest artifact metadata; for download, verifies the object exists in storage, issues a **short-lived presigned URL**, optionally caches it, and may write an **audit row** to DynamoDB.  
- **Health** — Liveness and readiness endpoints that probe Postgres, Redis, and RabbitMQ for operational use.

### 3.2 Worker service

- **Consumption** — Subscribes to the primary report queue with a configurable **prefetch** so several jobs can be in flight per process without unbounded memory growth from unacked messages.  
- **Claiming work** — Moves a job from **queued** to **processing** only if it is still **queued**, stamping **lock metadata**. This prevents two workers from processing the same logical job concurrently.  
- **Generation** — Loads template definition and entity-scoped data from Postgres, builds an XLSX in memory, uploads to object storage under a **structured key prefix** (environment, user, role, report type, date segments, then filename).  
- **Completion** — Inserts artifact metadata, sets job to **done**, updates Redis caches, publishes a **status event** on Redis pub/sub.  
- **Failure and retry** — On recoverable failure, increments retry count, returns job to **queued**, and sends the message to a **TTL-backed retry queue** that eventually dead-letters back to the main queue. After **max retries**, marks **failed** and rejects to DLQ.  
- **Stuck recovery** — Periodically finds jobs stuck in **processing** too long (e.g. worker crash), resets them to **queued**, and re-enqueues so the system self-heals.

### 3.3 PostgreSQL

Holds:

- **Jobs** — identity, status, checksum, retry fields, lock fields, timestamps, error summary.  
- **Artifacts** — link to job, storage URL, format, size, generation time.  
- **Domain data** — employees, teams, salary, attendance, leave, performance, etc., used to populate templates.

The schema is the **authoritative** record of whether a report exists and whether it succeeded or failed.

### 3.4 RabbitMQ

- **Primary queue** — Durable; holds `{ jobId }` (or equivalent) messages until a worker acknowledges them.  
- **Retry queues** — Durable; messages expire after a delay and are dead-lettered **back** to the primary queue to implement backoff without custom timers in the worker.  
- **Dead-letter queue** — Holds messages that failed processing after retries or were rejected without requeue, for inspection.

### 3.5 Redis

Used for:

- **Fast idempotency** — Short TTL cache from checksum to job id to avoid repeated database reads during storms.  
- **Operational caching** — Status and file hints for UI polling; presigned URL reuse for downloads.  
- **Events** — Pub/sub channel for “job status changed” notifications.

If Redis is unavailable, core behavior degrades to **more database reads** and **less caching**, but jobs still complete because Postgres and RabbitMQ remain authoritative.

### 3.6 Object storage (S3 API)

Stores immutable **binary artifacts**. Keys use a **prefix convention** so operators can list by environment, user, role, report type, and calendar date. Downloads are **not** served by streaming through the API in normal operation; clients use **presigned GET** URLs to download directly from storage, reducing API load.

### 3.7 DynamoDB (optional audit)

When a download is successfully authorized, the API may **upsert** a row in a single-table design (**HSRGP**) capturing user, report type, time dimensions, job id, and the presigned URL. This supports **audit and demos** (e.g. DynamoDB Admin). It is **best-effort** and must not block or replace Postgres/S3 as the system of record.

---

## 4. End-to-end data flow (complete workflow)

The following is the **happy path** from submission to download, followed by **variation paths** that still keep the system consistent.

### 4.1 Phase A — Client submits a report request

1. The client authenticates and obtains a session token.  
2. The client calls the **create report** API with template id, entity type and id, report mode, and mode-specific parameters.  
3. The API validates input. If invalid, it returns **4xx** and **no** job is created.  
4. The API computes a **checksum** representing the logical request (template + entity + mode-specific inputs).  
5. The API checks Redis (if available) for a cached mapping from checksum to job id. If found and the job still exists, it returns that job (**idempotent short path**).  
6. Otherwise the API queries Postgres by checksum. If a row exists, it returns that job and refreshes the Redis cache if possible.  
7. If no row exists, the API inserts a new **report_jobs** row with status **queued** and the checksum. The unique index ensures only one row wins under concurrent duplicate submissions.  
8. The API publishes a **durable message** containing the job id to RabbitMQ.  
9. The API responds **202 Accepted** with the job id and basic metadata.

At the end of Phase A, the **job exists in Postgres** and **work is queued**; no file exists yet in object storage.

### 4.2 Phase B — Worker picks up and processes the job

1. A worker receives a message from the primary queue (subject to prefetch limits).  
2. The worker attempts to transition the job from **queued** to **processing** using a **conditional update**. If zero rows were updated, another worker already claimed it or the job is not queued; the worker acknowledges the message and stops (**no duplicate processing**).  
3. The worker loads the job row, template definition, and entity-related data from Postgres.  
4. The worker builds the spreadsheet in memory and uploads it to object storage under the **structured key prefix**.  
5. The worker inserts a **generated_reports** row pointing at the `s3://` URL.  
6. The worker updates the job to **done**, clears lock fields, updates Redis caches, and publishes a **status event** on Redis pub/sub.  
7. The worker **acknowledges** the RabbitMQ message.

At the end of Phase B, the **artifact exists in storage** and the **job is done** in Postgres.

### 4.3 Phase C — Client checks status and downloads

1. The client polls the **job status** API (or consumes Redis events if integrated). While status is **queued** or **processing**, the client waits or backs off.  
2. When status is **done**, the client calls the **download** API.  
3. The API verifies the job is complete, resolves the artifact URL, and optionally checks that the object still exists in storage (guarding against storage wipes).  
4. If the object exists, the API returns a **presigned URL** (or redirects if that mode is enabled). It may cache the presigned URL in Redis for a short TTL. It may write or update the **HSRGP** audit row.  
5. The client downloads the file **directly from object storage** using the presigned URL.

### 4.4 Variation — Duplicate submissions under load

If many clients submit the **same logical request** at once, checksum uniqueness and the idempotent read-before-insert path ensure **at most one job row** and **one queue message** for that logical work (subject to the rare race handled by the database unique constraint). Clients receive the **same job id**, which is the desired behavior for billing-style spikes.

### 4.5 Variation — Transient failure during generation

If generation fails transiently, the worker increments **retry_count**, sets status back to **queued**, publishes to a **delayed retry queue**, and acknowledges the original message so it is not lost. After the TTL, the message returns to the primary queue. This preserves **one job id** across attempts.

### 4.6 Variation — Permanent failure or poison message

If retries are exhausted, the job is marked **failed** with an error summary, and the message is rejected to the **dead-letter** path. Operators can inspect DLQ messages and fix data or code before re-driving work through an admin retry flow if the product supports it.

### 4.7 Variation — Worker crash mid-job

The job may remain **processing** with a lock timestamp. The **stuck-job scanner** eventually resets such jobs to **queued** and re-enqueues them so another worker can complete them. This avoids permanent “stuck processing” without manual database edits.

### 4.8 Variation — Object storage wiped but database intact

Download checks may detect a **missing object**. The API returns a clear error indicating the file is missing from storage and that the user should **regenerate** the report. This avoids returning broken presigned URLs that fail in the browser with opaque S3 errors.

---

## 5. Assumptions

The design intentionally assumes the following. If any assumption is violated in production, behavior must be revisited.

### 5.1 Infrastructure

- **PostgreSQL** is highly available enough for your SLA, or outages are acceptable with degraded behavior (cannot create or complete jobs without it).  
- **RabbitMQ** is durable and sized for peak **enqueue** rate; disk and memory are monitored because durable queues store messages on disk.  
- **Redis** may be unavailable without losing correctness; only latency and duplicate submission handling degrade.  
- **Object storage** is S3-compatible and supports **presigned GET**; bucket lifecycle and access policies are managed by the platform team.

### 5.2 Security and tenancy

- **Authentication** is required for report APIs; anonymous public report generation is not the default model.  
- **Authorization** is role-based; cross-tenant isolation, if needed beyond current RBAC, is a product extension.  
- **Presigned URLs** are time-bounded; clients should not treat them as permanent links.

For the full login, JWT, permission loading, and route-guard flow, see **Section 11**.

### 5.3 Workload and idempotency semantics

- **Live** reports use a client-supplied **data last modified** (or equivalent) marker in the checksum so that “same template and entity but fresher data” legitimately creates a **new** job.  
- **Periodic** reports include the reporting period in the checksum so the same template and entity for **different periods** are distinct jobs.  
- **Duplicate suppression** applies to **logically identical** requests, not to “same user clicked generate many times with different parameters.”

### 5.4 Performance characteristics

- Spreadsheet generation is **CPU-bound** inside the worker; very large reports or extremely high parallelism on a single host can still saturate CPU. Horizontal scaling adds more worker processes to increase aggregate throughput.  
- The API remains lightly loaded during spikes **as long as** Postgres and RabbitMQ keep up with insert and publish rates.

### 5.5 Observability expectations

- **Logs and health checks** are sufficient for initial production operation.  
- **Full APM** (metrics, traces) is assumed to be added by the deployment team if required for formal SLOs.

---
Here is how Node.js fits into report generation in your stack: two separate roles (API vs worker), both on the same event loop + async I/O model, tied together by Postgres + RabbitMQ + Redis + S3.

1) API (Express on Node)
When someone calls create report (e.g. POST /api/reports):

Validate body (templateId, entityType, entityId, reportMode, etc.).
Dedupe using a checksum (hash of template + entity + period or dataLastModified), checked in Redis then Postgres; if a job already exists, return that job (no second queue message for the same logical request).
Insert a row in report_jobs with status = 'queued' and the checksum.
Publish a small JSON message to RabbitMQ queue report_jobs (publishReportJob in 40:49:c:\Users\Projects\Report Generation Platform\backend\src\rabbitmq\index.ts).
The HTTP handler then returns quickly (typically 202 with jobId). Node does not generate the Excel here; it only records intent and hands work to the queue.

2) Worker (another Node process)
The worker is a long‑running Node app that:

Connects to RabbitMQ, Postgres, Redis, and S3 (via AWS SDK).
Subscribes to report_jobs with prefetch so it can hold several unacked messages and process them concurrently at the I/O level (still one JS thread; overlapping awaits for DB/S3/network).
For each message:
UPDATE the job to processing (optimistic: only if still queued).
Load job + template (+ employee or team data) from Postgres.
Build an Excel in memory with ExcelJS (worksheets, rows).
Upload the buffer to S3 with a key like env=…/user_id=…/role=…/report_type=…/year=…/month=…/day=…/….xlsx.
INSERT generated_reports with file_url (s3://…).
UPDATE job to done, update Redis status/cache, publish a small event (if wired), ack the RabbitMQ message.
On failure: retry via delay queues or mark failed, nack to DLQ as implemented.
So “processing the entire report” in Node means: async pipeline of DB reads → CPU-ish Excel build → S3 put → DB writes, all driven by the event loop and callbacks/promises.

3) How Node “handles” load
Non-blocking I/O: while waiting on Postgres/RabbitMQ/S3, Node can run other callbacks (e.g. other messages if you had multiple workers or other work in the same process).
One thread for JS: heavy Excel work blocks the loop while the CPU runs ExcelJS; that is why prefetch > 1 helps throughput only when work is I/O bound; very large spreadsheets can still stall that worker until the chunk of sync work finishes.
Separation of processes: API stays responsive because heavy work is in the worker, not in the HTTP request path.
4) Download path (API again)
When the client calls download:

API reads Postgres for job + artifact, checks S3 object exists, presigns a URL (or redirects), and (in your setup) may write a row into DynamoDB HSRGP. That is still Node async I/O; no Excel regeneration.
Bottom line: Node does orchestration (HTTP, DB, queue, presign, Dynamo) and file generation (ExcelJS + S3 upload) in the worker, using async I/O + the event loop, with RabbitMQ decoupling “request report” from “build report.”

## 6. Periodic versus live report modes (detailed)

The platform distinguishes two **report modes**. They answer different business questions and therefore feed different fields into both **validation** and **idempotency (checksum)**.

### 6.1 Periodic reports

**Meaning:** the report is defined relative to a **named or agreed reporting period** (for example a payroll month, a tax quarter, or a fixed window encoded as a string the product understands). The client must supply **`reportPeriod`** when `reportMode` is `periodic`. Without it, the API rejects the request because the job would be ambiguous.

**Why it exists:** many enterprise reports are **not** “whatever the database looks like right now” but “the official numbers for period P.” Billing and reconciliation spikes often align with calendar boundaries, so the period is part of the **logical identity** of the work.

**Idempotency implication:** two requests for the same template, same entity, and **same period** are treated as the **same logical job**. Changing the period string changes the checksum, so a new job is created.

### 6.2 Live reports

**Meaning:** the report reflects data as of a **client-declared freshness marker**, carried as **`dataLastModified`** (typically an ISO-8601 timestamp or a value derived from the domain that changes when underlying data changes). The client must supply it when `reportMode` is `live`.

**Why it exists:** dashboards and support workflows often need “**the report as of the data state the user believes they are looking at**,” not an arbitrary period label. When upstream data changes, the client is expected to send a **new** `dataLastModified` so the platform can legitimately enqueue **new** work.

**Idempotency implication:** the same template and entity with the **same** `dataLastModified` collapse to one job. If data is updated and the client sends a **new** timestamp, the checksum changes and a **new** job is allowed—even if the previous job for an older timestamp is already done.

### 6.3 Practical comparison

| Aspect | Periodic | Live |
|--------|----------|------|
| Primary “versioning” input | `reportPeriod` | `dataLastModified` |
| Typical use | Month-end, quarter-end, scheduled batches | On-demand, “refresh after edit” |
| Stored on job row | `report_period` populated; `data_last_modified` may be null | `data_last_modified` populated; `report_period` may be null |
| Duplicate suppression key | Template + entity + **period** | Template + entity + **freshness marker** |

---

## 7. Checksum: generation, storage, and how it is checked

The checksum is the **fingerprint of a logical report request**. It is how the system implements “**same request → same job**” under concurrency.

### 7.1 How the checksum string is built

Before hashing, the API builds a **canonical string** from stable identifiers (pipe-separated):

- **Periodic mode:**  
  `templateId | entityType | entityId | reportPeriod`  
  Then the string is hashed with **SHA-256** to produce a fixed-length hex digest.

- **Live mode:**  
  `templateId | entityType | entityId | dataLastModified`  
  Then the same **SHA-256** hash is applied.

The hash is deterministic: identical inputs always yield the same checksum. Any change to template, entity, mode-specific field, or spacing inside the concatenated values changes the digest.

### 7.2 Where the checksum is stored

When a **new** job is inserted, the checksum is written to the **`report_jobs.checksum`** column. The database enforces **uniqueness** on this column, so two concurrent inserts with the same checksum cannot both succeed: one transaction wins and the other fails the unique constraint (the application layer is structured so the common case is “find existing row first,” and the constraint is the safety net for races).

### 7.3 How the checksum is checked (fast path, slow path, safety net)

When a create request arrives, the service computes the checksum and then checks in **three layers**, in order:

1. **Redis cache (optional fast path)**  
   Key pattern: `report:checksum:<digest>` → value is the **job id**.  
   If Redis returns a job id, the API loads that job by id from Postgres. If it still exists, that job is returned immediately—no insert, no new queue publish.  
   If Redis is down or empty, processing continues without failing the request.

2. **Postgres lookup (authoritative path)**  
   The API queries for an existing job with the same checksum. If found, it returns that job and **refreshes** the Redis mapping with a short TTL so the next duplicate spike hits Redis.

3. **Insert new job (only if no row exists)**  
   If no row matches, a new job row is inserted with `status = queued` and the checksum, then a message is published to RabbitMQ.

The **unique index on checksum** guarantees that even if two identical requests slip past Redis and both attempt insert at the same instant, only one row can exist. The loser should be handled as a conflict in application code or retried as “fetch by checksum”; in practice the read-before-insert path makes collisions rare.

### 7.4 Relationship to the queue message

Publishing to RabbitMQ happens **after** a successful insert of a **new** job. If the service returns an **existing** job from idempotency, it does **not** publish again—otherwise duplicate messages would recreate duplicate processing attempts for the same job id (wasted work and confusing metrics).

---

## 8. Storing Excel reports in S3 / LocalStack (keys, bucket, and upload)

LocalStack provides an **S3-compatible endpoint** on the developer machine (for example port **4566**). The application uses the **AWS SDK for JavaScript** configured with a **custom endpoint**, **path-style addressing**, and static credentials (for LocalStack, commonly `test` / `test`). The **bucket name** defaults to **`report-storage`** and must exist before uploads succeed.

### 8.1 What gets uploaded

The worker builds an **XLSX** byte buffer in memory, then calls **PutObject** with:

- **Bucket:** configured bucket name (e.g. `report-storage`).  
- **Key:** a string path described below.  
- **Body:** the binary workbook.  
- **Content-Type:** for XLSX, the standard Office Open XML spreadsheet MIME type so browsers and tools recognize the file type.

### 8.2 Canonical URL stored in Postgres

After upload, the worker stores the artifact location as a **`s3://` URL** in **`generated_reports.file_url`**, for example:

`s3://report-storage/<key>`

This form is **stable** and independent of HTTP base URLs, presigning parameters, or clock skew. All download logic parses this URL back into **bucket** and **key** when presigning or checking existence.

### 8.3 Hierarchical object key layout

Object keys are not flat random names. They follow a **prefix ladder** that mirrors operational concerns:

`env=<environment>/user_id=<requester-uuid>/role=<admin|hr|finance|sde|unknown>/report_type=<template-name-slug>/year=<yyyy>/month=<mm>/day=<dd>/<file-name>.xlsx`

- **`env=`** comes from configuration (for example `dev` in local `.env`). It lets you separate objects per deployment stage in the same bucket if desired.  
- **`user_id=`** is the UUID of the user who **queued** the job (`requested_by`), or a sentinel like `unknown` if missing.  
- **`role=`** is derived from that user’s role in the database (lowercased known roles, else `unknown`).  
- **`report_type=`** is a **slug** of the template name (safe characters, bounded length).  
- **`year` / `month` / `day`** are taken from **UTC** at the time the worker builds the path, so listing by calendar date is predictable.  
- The **filename** is typically a combination of template slug, entity slug where applicable, and **job id** plus `.xlsx`, so objects remain unique even within the same day folder.

If no custom filename is computed for a code path, the worker falls back to:

`<reportPathBase>/<jobId>.xlsx`

### 8.4 Why this layout matters under scale

Prefixes allow **bulk listing**, **lifecycle rules** (“delete `env=dev/` after N days”), and **support debugging** (“show me everything generated for user X on date D”). It also avoids putting unbounded cardinality only at the bucket root.

### 8.5 LocalStack caveats

LocalStack is **ephemeral** unless you mount persistent volumes. Recreating the container **drops objects** while Postgres may still list old `s3://` URLs. The download path therefore validates object existence before returning a presigned URL.

---

## 9. Presigned URLs for report downloads (generation, cache, and checks)

End users should download large binaries **from object storage** rather than streaming through the API. The standard pattern is a **time-limited presigned GET URL** produced with SigV4 parameters compatible with the configured endpoint (LocalStack or real AWS).

### 9.1 Preconditions before any URL is returned

When the client calls the download API, the server:

1. Loads the job and its **latest** artifact metadata from Postgres.  
2. If the job is not **`done`** or there is no artifact row, responds with **not ready** (conflict): the client must wait or poll status.  
3. If the job is done, **parses** the `s3://bucket/key` URL and issues a **HeadObject** (or equivalent) to verify the object **exists**. If the object is missing (storage wiped, wrong bucket, wrong key), the API returns a **missing file** conflict rather than a URL that will fail in the browser.

### 9.2 How the presigned URL is generated

If the object exists, the API builds an AWS SDK **`GetObject`** command for that bucket and key and asks the **S3 request presigner** to mint a URL that includes authentication query parameters (algorithm, credential scope, date, expiry, signature). The default expiry used for downloads is on the order of **one hour** (configurable in code).

The presigner uses the **same** endpoint, region, credentials, and path-style setting as normal S3 client operations, so LocalStack and AWS behave consistently from the application’s point of view.

### 9.3 Where presigned URLs are stored (and where they are not)

Presigned URLs are **not** written back to Postgres as the canonical artifact location. The canonical value remains the **`s3://`** URL on the artifact row.

To avoid re-signing on every click during a support session, the API stores the presigned URL temporarily in **Redis** under a key scoped by **artifact id**, with a TTL aligned to the signature lifetime (on the same order as one hour). On subsequent download requests, if Redis still holds a URL, it is reused until expiry.

### 9.4 Audit trail (optional)

After a successful presign, the API may asynchronously write a row into **DynamoDB (`HSRGP`)** capturing metadata and the presigned URL for operator visibility. This is **best-effort** and does not change the download contract if DynamoDB is unavailable.

---

## 10. System behavior under concurrency and failure (expanded)

### 10.1 Many concurrent creators

Thousands of simultaneous **POST** requests produce contention on Postgres and RabbitMQ, not on in-memory structures. Idempotency ensures **duplicate logical work collapses** to one job. The unique checksum index ensures **no duplicate rows** even under races.

### 10.2 Many concurrent workers

Multiple worker processes compete for messages. The **conditional update** from `queued` to `processing` ensures **at most one** worker owns a job at a time. Others acknowledge and skip if they lose the race.

Prefetch allows a worker to hold multiple in-flight jobs; under CPU-heavy Excel generation, very high prefetch on a single machine can still bottleneck—tuning is a capacity exercise.

### 10.3 Worker crash mid-flight

A crash after claiming work can leave **`processing`** without completion. The **stuck-job scanner** eventually returns such jobs to **`queued`** and re-enqueues them. This converges the system back to a consistent state without manual database surgery for the common case.

### 10.4 Transient errors during generation

The worker increments **retry_count**, returns the job to **queued**, and routes the message through **delayed retry queues** that feed the main queue again. This implements backoff without a bespoke scheduler.

### 10.5 Exhausted retries and poison messages

After **max retries**, the job is marked **failed** with a truncated error string, and the message is rejected to the **dead-letter** path so operators can inspect what repeatedly failed.

### 10.6 Partial writes

The implementation aims for a clear ordering: upload artifact, insert artifact row, mark job done. Partial failures surface as **failed** jobs or **stuck** jobs recoverable by the scanner, rather than silent “done without file” states when storage rejects the upload.

---

## 11. Authentication and authorization

The API is an **Express** application. Most business routes live under **`/api/...`**. Security is layered: **prove identity** (authentication), then **prove entitlement** (authorization), with a few **narrow exceptions** for login and static-like assets.

### 11.1 Identity model and roles

Users are stored in Postgres with a **single primary role** label used in the JWT and for display: **`admin`**, **`hr`**, **`finance`**, or **`sde`**. Authorization strings are finer-grained: permissions are stored as **`resource:action`** pairs (for example `reports:view`, `users:create`) and are **assigned to roles** in the database, not hard-coded only in application logic.

A user may be linked to one or more **application roles** through **`user_roles`**; effective permissions are the **distinct union** of all permissions attached to those roles via **`role_permissions` → `permissions`**.

### 11.2 Logging in (authentication)

1. The client sends **`POST /api/auth/login`** with **email** and **password** (and optionally **device** metadata for audit).  
2. The server loads the user by email. If no row exists, it responds with a **generic** invalid-credentials message (to avoid email enumeration in logs and responses).  
3. If the account exists but **`is_active`** is false, the server returns **403** with an explicit “deactivated” message.  
4. Otherwise the password is checked against the stored **hash** (bcrypt-style verification in the auth service). On failure, the same generic **401** as a missing user.  
5. On success the server issues a **JSON Web Token (JWT)** signed with **`JWT_SECRET`**. Claims include **`sub`** (user id), **`email`**, and **`role`**. Configured **session lifetime** for API tokens is **seven days** (`expiresIn: '7d'`).  
6. Side effects (non-blocking where noted): **last active** and **last login** timestamps are updated; **login audit** and **device** rows may be recorded for security visibility.

The response body includes **`token`** and a **`user`** object for the UI. The client must send that token on subsequent calls.

### 11.3 Authenticating each HTTP request

Protected routes use middleware that:

1. Reads **`Authorization: Bearer <token>`**. If the header is missing or malformed, the API returns **401**.  
2. **Verifies** the JWT signature and expiry with the same secret. On failure, **401** (“invalid or expired token”).  
3. Attaches **`req.user`** (`id`, `email`, `role`, `is_active` treated as true for callers that passed verification).

Additionally, **`last_active_at`** in the database is updated **at most once per minute per user**, gated by a short-lived **Redis** key, so every API call does not write to Postgres.

**Public or special-case HTTP endpoints** (examples):

- **`POST /api/auth/login`** — no prior token.  
- **`GET /api/auth/login`** — returns **405** with `Allow: POST` so misconfigured clients get a clear signal.  
- **`GET /api/auth/avatar?t=...`** — serves avatar bytes for `<img src>` without a Bearer header. The query parameter carries a **separate short JWT** whose payload includes **`purpose: 'avatar'`** and **`sub`** (user id), with a **longer expiry** (on the order of **30 days**). The handler verifies that token, loads the user’s **`avatar_url`** from the database, then **streams the object from S3** through the API so browsers are not blocked by CORS on direct bucket URLs.

### 11.4 Loading permissions (authorization prerequisites)

Many routers apply **`authenticate`** first, then **`loadPermissions`** on every request in that mount:

1. If there is no **`req.user`**, respond **401**.  
2. Otherwise resolve the user’s permission codes from **Postgres** with a join across **`user_roles` → `roles` → `role_permissions` → `permissions`**, producing strings like **`${resource}:${action}`**.  
3. Results are cached in **Redis** under **`auth:perms:<userId>`** as a JSON array for **10 minutes** to reduce load. If Redis is down, the service falls back to the database only.

The resolved set is stored on the request as **`req.permissions`** (a **`Set`** of strings) for downstream middleware and handlers.

### 11.5 Enforcing permissions on routes

After permissions are loaded, individual endpoints use either:

- **`requirePermission('resource:action')`** — user must have **that exact** code; otherwise **403** with the missing permission echoed for debugging.  
- **`requireAnyPermission([...])`** — user needs **at least one** of the listed codes; otherwise **403** listing the acceptable set.

**HTTP status semantics:**

- **401 Unauthorized** — no valid identity (missing/invalid/expired token, or no user on request).  
- **403 Forbidden** — identity is known, but the user lacks the required permission (or permission set could not be loaded, which surfaces as **500** in the permission loader on database errors).

**Examples of how this maps to product areas:**

- **Report templates and jobs** (`/api/reports/...`): the router applies **`authenticate` + `loadPermissions`** to all routes in the mount. Listing templates allows several create/view permissions; creating a job requires one of **`reports:create`**, **`reports:create_team`**, or **`reports:create_finance`**; reading job status allows **`reports:view`** or **`reports:view_all`**; download allows **`reports:download`** or **`reports:view_all`**.  
- **Admin, HR, Finance, Me** namespaces each compose **`requirePermission`** appropriate to that surface (users, teams, employees, notifications, payroll, self-service profile, and so on).

The **`GET /api/me/permissions`** (or equivalent) endpoint lets the frontend **discover** which UI controls to show, aligned with the same codes the API enforces.

### 11.6 Realtime (WebSocket) authentication

The HTTP server also exposes **`/ws`**. On connection, the client passes the **same API JWT** as a query parameter **`token`**. The server **verifies** it with **`verifyToken`**, extracts **`sub`** as **`userId`**, and associates the socket with that identity for **subscribe / unsubscribe** messages keyed by **`jobId`**.

This path proves **who** is connected but does **not** re-run the SQL permission loader on each message; **job-level secrecy** for status updates should be aligned with product rules (today, HTTP report job detail explicitly notes that **requested_by** is not yet enforced for read/download—see below).

### 11.7 CORS and credentials

The API enables **CORS** with **`credentials: true`**. Allowed **origins** come from configuration (comma-separated); wildcard **`*`** is not used with credentials. **`Authorization`** is listed among allowed headers so browsers may send the Bearer token on cross-origin XHR/fetch when the origin is allow-listed.

### 11.8 Worker and queue trust boundary

**Report generation workers** connect to **Postgres, Redis, RabbitMQ, and S3** with deployment credentials. They **do not** validate end-user JWTs for each message; trust is that **only the API** publishes job messages after authentication and permission checks. Hardening at the message layer (signed payloads, mTLS, dedicated service accounts) is a deployment concern beyond the default app wiring.

### 11.9 Current limitations and extension points

- **Report job read and download** require global report permissions but **do not** currently restrict rows to **`requested_by === current user`**. A user with **`reports:view_all`** (or similar) is intentionally broad; tightening per-job ownership is a documented extension point in the report routes.  
- **Permission cache**: changing a user’s roles in the database may take up to the **Redis TTL** (10 minutes) to be visible unless cache keys are invalidated (invalidation is not universally wired on every user update—operational awareness matters).  
- **JWT role vs DB roles**: the token embeds a **role snapshot** at login time; if an admin changes a user’s role in Postgres, the **old role string remains in the JWT** until expiry or re-login. Permission checks use **DB-resolved** `req.permissions`, which can diverge from the stale **`req.user.role`** field for display—product teams should prefer permissions for behavior and treat JWT role as a hint unless tokens are refreshed on role change.

---

## 12. Summary

This platform implements a **classic asynchronous job pipeline**: durable **enqueue**, **idempotent** intake, **safe concurrent claiming**, **worker-side generation**, **artifact persistence**, **retry with backoff**, **stuck recovery**, and **direct-to-storage download**. Data flows from the client through the API into **Postgres and RabbitMQ**, through workers into **S3**, and back to the client via **presigned URLs**, with **Redis** improving latency and UX and **DynamoDB** optionally improving auditability.

The assumptions in **Section 5** define infrastructure and product boundaries; **Section 11** describes how **authentication and authorization** gate access to that pipeline and to administrative APIs.