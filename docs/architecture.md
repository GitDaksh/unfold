# How Unfold builds a map

## System shape

Use a single TypeScript repository with two deployable processes, a Next.js web application and a long-running Node.js indexer. PostgreSQL owns jobs, immutable graph snapshots and tour metadata. The browser loads bounded slices and uses Cytoscape.js for rendering. A Web Worker operates on serializable graph data. The product path has no AI service dependency.

```mermaid
flowchart LR
  Reader["Browser · map and accessible outline"] -->|"URL, selection or query"| Web["Next.js · HTTP and views"]
  Reader <-->|"layout request and positions"| Layout["Web Worker · bounded layout"]
  Web -->|"enqueue, authorize, query"| DB[("PostgreSQL")]
  Indexer["Node indexer · leased jobs"] <-->|"claim, stage, publish"| DB
  Indexer -->|"metadata, trees, blobs"| GitHub["GitHub REST API"]
  Web -->|"resolve revision and verify public access"| GitHub
  Indexer -->|"bounded text"| Parser["isolated parser process · Tree-sitter"]
  Parser -->|"facts and diagnostics"| Indexer
```

Create directories when their first implementation lands. Each module has a specific owner and boundary.

| Module | Owns | Boundary |
| --- | --- | --- |
| `apps/web` | Next.js views, route handlers, anonymous sessions, admission control and graph DTOs | Calls repository/graph services. Keeps parser binaries and credentials off the client. |
| `apps/indexer` | Lease loop, GitHub fetch coordination, subprocess limits and transactional publishing | Orchestrates adapters. Has an independent restart and concurrency limit. |
| `packages/analysis` | Versioned grammar adapters, import resolution, symbols, edges and diagnostics | Pure over an in-memory file manifest and text. Has no network or database access. |
| `packages/graph` | Edge kinds, IDs, traversal, diff rules and serializable query/result shapes | Imports no Next.js, PostgreSQL or rendering code. Both browser and server can use its types. |
| `packages/storage` | Migrations, job and snapshot repositories, indexes and batched graph reads | All SQL is parameterized. Storage types stay within this boundary. |
| `packages/github` | Canonical URL → stable repository ID, public visibility, immutable refs, paged files and quota handling | Makes requests through one bounded transport. Tests can provide recorded responses. |

The local Compose stack runs the two processes and PostgreSQL 17.12. A one-shot migration service takes a PostgreSQL advisory lock and applies pending, ordered SQL files in a transaction before either application starts. The first migration establishes stable GitHub repository IDs. The second adds the immutable snapshot identity tuple. Apply an additive correction for a faulty migration and back up persisted data before an incompatible change. The third migration grants the application role scoped DML and sequence access for inventories, alongside read access for readiness checks.

Both services answer `/health/live` from their process and `/health/ready` from a bounded, uncached query against the expected schema. A missing table, missing permission or lost connection yields HTTP 503. The indexer processes one inventory at a time per process. Additional indexer instances can claim independent jobs. Keep the web and indexer on the same release of the shared packages. Deploy the indexer to a host that supports long-running processes. A web-only serverless deployment cannot drain the queue.

## From URL to snapshot

1. Validate the URL and build a fresh GitHub API request from the validated owner and repository name. Fetch public metadata using an anonymous or public-only credential. Use the numeric repository ID as identity so rename and case changes preserve cache keys. Resolve the selected ref once.
2. Admission reserves a request for the browser session. Deduplicate analysis by `(repo_id, commit_sha, analyzer_version, config_digest)`. The digest covers resolver rules, language set and limits that affect output. Concurrent sessions can subscribe to the same analysis. Return a request ID with a status URL.
3. A worker claims a queued job with `FOR UPDATE SKIP LOCKED`, a renewable lease, attempt number and fencing token. Fetch the tree at the pinned commit. A truncated recursive tree triggers bounded per-directory enumeration. Skip submodules, links, vendored/generated directories, binary files and oversize files. Report reason counts. Fetch eligible blobs by object ID and account for decoded bytes as they arrive.
4. Parse files out of process with pinned Tree-sitter grammars. Extract facts before resolving across files. Persist attempt-scoped staging in batches. Resolve against the complete eligible manifest and attach diagnostics to incomplete input. Cache raw parse facts by blob SHA, grammar version and language. Recompute cross-file resolution for each manifest because changing a target can invalidate unchanged callers.
5. In one transaction, verify the current fence and lease, attach the sealed attempt to the snapshot and mark the job ready. Queries read only sealed data. A crash leaves reclaimable staging and the previous sealed snapshot. After three transient attempts, expose a typed failure and explicit retry. A refresh gets its own request and identity if inputs changed.

User-facing request states are queued, fetching, parsing, resolving, ready, failed and cancelled. A ready result includes a completeness report. A session can cancel its subscription. Stop the underlying job only when every subscription is gone. Workers check cancellation between batches. A stale or cancelled attempt cannot publish.

### GitHub reads in the explorer

The explorer and the live smoke use `@unfold/github`. It accepts a public repository root, validates GitHub’s canonical name and numeric identity, resolves the default branch once, and uses immutable object IDs for tree and blob reads. Requests omit credentials and reject redirects. For a moved repository, use its current URL. The adapter runs in the browser today and can also run under Node 24.

A complete recursive tree normally costs one tree request. A truncated response, or one above 4 MiB, triggers breadth-first directory reads from the pinned root. Discarding the partial recursive prefix avoids duplicate or misleading results. Recovery reads at most 16 directories and keeps up to 2,000 entries. A large or still-truncated directory produces an explicit coverage reason. Each GET has a ten-second deadline and can retry one 502, 503 or 504. An upstream delay above one second is returned to the caller. Quota responses carry a retry time when GitHub provides one. Revisit these interactive limits when durable indexing has its own admission and byte budgets.

A file preview fetches only the selected regular file by blob SHA. The adapter checks the advertised length and caps streamed bytes at 1 MiB before UTF-8 decoding. The browser renders the excerpt as plain text. Changing selection cancels an outstanding preview. Submodules and symlinks remain inventory entries.

### Durable inventory imports

Compose sets `UNFOLD_DURABLE_IMPORTS=1` on the web service. Both the web service and long-running indexer need the same migrated PostgreSQL database. Provision the `unfold_runtime` role before migration. For a web-only deployment, leave the flag unset. A hosted durable deployment needs HTTPS and an ingress that preserves the public host and scheme.

`POST /api/imports` accepts a JSON `url` and requires a matching Origin. It returns a random subscription ID, commit SHA and status URL. A new subscription receives 202, or 200 for an already sealed inventory. An HttpOnly, SameSite=Strict session cookie authorizes status and cancellation, and only its digest is stored. HTTPS sets Secure. Local HTTP is limited to loopback hostnames. `GET /api/imports/{id}` returns lifecycle state with a snapshot on successful publication. `DELETE` is idempotent and cancels only that subscription. Visiting `/imports/{id}` resumes polling in the same browser.

A short transactional admission lock caps starts at 6 per minute per session and 60 across the installation. A second short transaction serializes deduplication and the 64-active-job queue cap. Behind a trusted ingress that overwrites X-Real-IP and prevents direct access, `UNFOLD_TRUST_PROXY_IP=1` adds 20 starts per minute per client address. Local defaults ignore forwarded client addresses. GitHub calls take place outside database locks.

The 2,000-entry provider cap lets one attempt stage its inventory in a single JSONB value. A fenced transition makes the value visible only in the ready state. This keeps a directory listing atomic and avoids per-file writes during F03. Normalize when analysis needs indexed file-level queries in F05. The unique live-job index covers the repository ID, commit, analyzer version and configuration digest via the snapshot identity. Subscriptions to a failed or cancelled job keep that terminal outcome when a later submission retries.

A worker claims with `SKIP LOCKED`, renews its 30-second lease every 10 seconds, and checks the attempt and expiry on staging, publication and failure. Reclaiming a lease clears old staging. The worker rechecks public identity before publishing. A ready read checks it again before fetching content. Access denial on a ready read invalidates the repository’s cached payloads. Timeouts and quota failures withhold content and permit retry. A transient attempt backs off and respects a later provider reset, up to three attempts. Jobs, subscriptions and payloads expire after seven days. Repository and snapshot identity rows remain available to other features.

The migration is additive and preserves existing snapshot identities. For an application rollback, disable durable intake, stop the new worker and redeploy the prior web and worker builds with the schema retained. A later compatible worker can reclaim expired leases. Back up PostgreSQL before making manual retention or schema changes.

## Storage and contracts

| Relation or key | Important fields and invariants |
| --- | --- |
| Repository and snapshot | Numeric provider ID, canonical name, full SHA, analyzer version, config digest, sealed attempt, summary and expiry. Unique input tuple. |
| Request, job and attempt | Session-scoped request ID, job reference, phase, progress counters, next retry, lease owner, expiry and monotonic fence. One active job per input tuple. |
| File and symbol | Composite snapshot ID plus path or qualified declaration key, blob SHA, language, qualified name, kind and stored byte range. Distinguish same-name scopes by declaration anchor. |
| Edge and occurrence | Kind, from ID, to ID, snapshot ID, evidence file/range and resolution rule. Keep each occurrence. Adjacency deduplicates by endpoint pair and kind. Enforce same-snapshot endpoints. |
| Diagnostic | File/range if known, category, reason and counts. Includes ambiguous, unresolved, excluded and capped cases. |
| Tour | Random public ID, hashed management capability, pinned snapshot, ordered stops, expiry and revocation. Store graph references and short plain-text captions. |

Index adjacency by `(snapshot_id, kind, from_id)` and its reverse ending in `to_id`. Index normalized path and qualified name for search and use keyset pagination with a stable tie breaker. Namespace all caches by snapshot and authorization policy. Compare across commits with path and qualified declaration keys, keeping raw node IDs snapshot-local. Recognize a move only when content/declaration matching is unique. Otherwise show deletion and addition.

| Planned request | Response and failure behavior |
| --- | --- |
| `POST /api/imports` with repository URL | `202` with request ID and resolved commit, or `200` for a sealed cache hit. Malformed input gets `400`, inaccessible repositories `404`, quota `429` with retry guidance. |
| `GET /api/imports/{id}` and `DELETE /api/imports/{id}` | Session-authorized progress or idempotent cancellation. Poll with backoff. A reload resumes an active request. |
| `GET /api/snapshots/{id}/nodes` | Search, folder scope and cursor return bounded results with full SHA, coverage and pagination metadata. |
| `GET /api/snapshots/{id}/neighbors` | Node ID, edge kind, direction and depth identify a query. Response includes witness paths, evidence, visit depth and any truncation reason. |
| `GET /api/comparisons/{id}` | Sealed, same-analyzer base and head, with paged added and removed entities. Missing or incompatible inputs have a typed unavailable state. |
| `POST /api/tours`, `GET /t/{id}`, `DELETE /api/tours/{id}` | Creation pins the snapshot for the tour lifetime and issues a separate revocation capability. Revocation invalidates future reads. |

Return structured errors with a stable code, user-safe message, retryability and request ID. Reads verify repository visibility before returning data. Pending analysis, empty results and expired results have distinct UI states. Responses for expired tours use the same unavailable page as revoked or inaccessible tours.

## Semantics and algorithms

**Module resolution.** Record a syntactic import with its source literal and binding even when resolution fails. For a relative ESM import, normalize separators and remain within the repository. Start with the exact file. For explicit emitted JS extensions, try the matching TypeScript source counterpart when the exact file is absent. For extensionless imports, try supported source extensions, then directory indexes. At a given fallback tier accept a unique candidate and report ties. Keep type-only edges distinct. Bare packages are external boundaries. Cap alias/re-export walks with a visited set.

**Calls and impact.** Bind direct call expressions to their lexical declaration or to a resolved import/export binding. A shadowed name takes precedence over an import. Keep unresolved dynamic calls attached to their source site. Store `caller → callee` separately from `importer → module`. Breadth-first search walks forward for dependencies and backward for potential impact, with a visited set, deterministic neighbor order and one shortest witness per discovered node. Keep the seed separate, including in recursive cycles. Evidence always uses the original forward edge even when traversed in reverse. Convert byte offsets to one-based GitHub line ranges against the same pinned blob, including multi-byte text and CRLF.

**History and reviews.** Time machine compares any two selected reachable SHAs within the advertised history window. For a PR, resolve the observed base/head and their merge base, then compare merge base to head. Record all three SHAs and the source repository IDs for forks. Persist materialized snapshots on demand and compare normalized edge identities. A changed function body with identical edges is a source change with zero architecture-edge changes. Mark results partial when either side is partial.

**Derived views.** Use strongly connected components on runtime import edges, including self-imports. Complexity starts at one per function and adds one per conditional branch (`if`, loops, ternary, non-default switch case and catch). Nested functions have separate scores. For duplication, hash contiguous 40-token windows after removing trivia and normalizing literal values, verify token equality on matches and merge adjacent overlapping matches. Suppress self-overlap and show both ranges. API discovery reads the promised route conventions and exported method bindings. Contributor counts assign one touch per commit per path across at most 100 first-parent commits, annotated with the selected window. Skip merge side histories, collapse unmapped authors to “Unmapped”, use public logins and omit email addresses.

## Capacity, privacy and operations

These are starting limits to test. Limit an import to 2,000 eligible files, 1 MiB per file, 25 MiB total decoded source and five minutes of active processing. Start with two active jobs per worker, a capped queue, and per-IP/session admission with a global ceiling. Walk files in deterministic order. Report the omitted-count lower bound when enumeration stops early. Serve an initial folder summary, then up to 250 nodes and 600 edges per slice at depth one to three. Server traversal also caps examined edges and elapsed time. Partial data carries the specific budget reached. A Web Worker computes positions for plain graph data; Cytoscape applies positions on the main thread. Ignore stale worker responses after a new selection.

Allowlist HTTPS GitHub API endpoints, reject embedded credentials, ports, query strings and traversal components, and disable automatic redirects. Rebuild URLs from validated IDs. Read configuration files as bounded data. Do not install packages from a submitted repository or load its executable configuration. Run parser children with a read-only filesystem view, no credentials or egress, an enforced memory ceiling and external wall-clock termination. Use bounded, redacted logs.

Use same-origin mutation requests, CSRF checks and HttpOnly, SameSite cookies with Secure enabled in production. Tour management capabilities are high-entropy, stored hashed and excluded from analytics, logs and public URLs. Render repository strings and captions as text. Serve tour and graph responses with private, no-store caching. On every public graph/tour request recheck anonymous public visibility, including both sides of a fork comparison, and fail closed on provider errors. Origin requests cost GitHub quota. Budget this explicitly and expose a retryable state if the visibility check is throttled. A private-only token would defeat this check.

Discard raw source buffers after parsing. Expire unpinned snapshots and diagnostics after seven days, and tours after at most seven days. Keep only the facts necessary for evidence links and queries. A visibility change disables reads immediately on the next check and queues deletion of affected snapshots, facts and tours. Retain redacted queue depth, phase durations, cache hits, parser exits, quota waits and cap/skip counts as operational metrics. Version migrations, test backup restoration and use expand/contract for schema changes shared by web and indexer.

## Decision record

| Constraint | Decision and cost | Revisit trigger |
| --- | --- | --- |
| Indexing outlives a web request | Use a separate worker and PostgreSQL leases. Web and worker share deployment-compatible contracts. Fencing and orphan cleanup add explicit responsibilities. | Queue latency or lock contention consumes the measured import budget after tuning. |
| A graph must remain explainable | Use Tree-sitter with a deliberately bounded resolver. Queries carry evidence and coverage; dynamic dispatch reduces recall. | A measured sample shows one unsupported binding class dominates missed user journeys. Consider a bounded TS compiler adapter. |
| Reverse traversal and snapshot diffs need predictable reads | Use two adjacency indexes and bounded breadth-first batches in PostgreSQL. Additional indexes cost writes and storage. | The reference query misses its latency target after query-plan inspection and index tuning. |
| Large maps must remain navigable | Start with grouped folders and fetch slices. Worker layout keeps input responsive; the initial view omits detail until requested. | Tests show frequent cap hits during the core journey or time spent applying positions exceeds the budget. |
| Immutable tours must respect changing visibility | Recheck against GitHub before reads and cap retention. This costs requests and makes public reads dependent on GitHub availability. | Verified quota measurements justify a visibility-aware GitHub App design with an explicit revocation SLA. |
