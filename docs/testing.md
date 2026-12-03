# How Unfold earns a release

## Checks available now

Use the pinned Node and npm versions from the README. Run the following at the repository root.

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm run test:stack
```

`npm run check` lints Markdown, validates local links, lints runtime code and type-checks all three workspaces. The negative type assertions verify the shared compiler contract. The production build emits the standalone Next.js server and compiles the indexer and storage package.

The stack test requires Docker Compose v2. It allocates a unique project, random loopback ports and a fresh volume, builds the production image and launches the local stack. Storage tests create uniquely named databases on that disposable instance. They check empty and concurrent migrations, repeat application, an upgrade with a pre-existing repository, uniqueness and foreign-key constraints, and the restricted runtime role. The process test stops PostgreSQL, checks liveness and HTTP 503 readiness on both services, restarts the database and requires both services to return HTTP 200 again. Cleanup removes the test project's volume.

For the storage suite alone, start the local stack and run `npm run test:runtime`. CI runs the foundation checks and the stack test in separate jobs. [Local setup](../README.md) · [PR sequence](roadmap.md)

## Explorer preview

Run `npm run test:explorer` for URL validation, immutable refs, tree bounds, upstream failures and source permalinks. After `npm run build`, install Chromium with `npx playwright install chromium` and run `npm run test:ui`. The **Explorer browser tests** CI job exercises the production homepage on desktop and narrow mobile viewports and uploads rendered screenshots. It uses the real bundled Unfold revision for navigation and a controlled GitHub HTTP boundary for the import and failure journeys. The full Compose outage suite still checks the web and indexer processes separately.

## Durable import verification

`npm run test:stack` exercises the import API and two successive indexer processes against PostgreSQL. The test-only preload supplies GitHub responses at the HTTP boundary. It holds a tree read, kills the first worker, expires its lease in the test database and starts a replacement. Two concurrent subscribers yield one ready inventory at the pinned SHA, and the cancelled subscriber cannot read it. Separate assertions reject a stale attempt, deny access across sessions, cap retries and admission, and clear staged data when visibility is lost before publication or after a cache hit. The suite creates and removes its own databases. Browser tests cover refresh-to-ready and keyboard cancellation at both viewport sizes.

## The reference repository and its oracle

F04 adds a small, licensed test repository written for Unfold. Commit the source, the expected facts and the reasoning behind each answer. Include the following four declarations and actual imports across three files. This table specifies what the fixture author must build.

| File | Function | Resolved calls in source order |
| --- | --- | --- |
| `src/checkout.ts` | `checkout` | `quote` |
| `src/pricing/quote.ts` | `quote` | `normalizePrice`, imported under a local alias |
| `src/pricing/normalize.ts` | `normalizePrice` | None |
| `src/checkout.ts` | `preview` | `normalizePrice` |

Expect dependency traversal from `checkout` at depth two to include `quote` at one hop and `normalizePrice` at two. Reverse traversal from `normalizePrice` must include `quote` and `preview` at one hop, then `checkout` at two. Its outbound result must be empty. Store each expected source line independently. Changing the alias spelling must preserve the destination. Add separate fixtures for recursion, a diamond, an unresolved dynamic call, shadowing, re-export loops, type-only imports, ambiguous extension candidates and malformed UTF-8. Keep the base fixture easy to read.

Use a small generated Git history with fixed authors and timestamps for comparisons. Include a divergent base, a fork head, an added caller, a deleted leaf, a pure move and a body-only change. Record expected SHAs from the generated history, expected edge deltas and a handwritten contributor touch ledger. A same-SHA comparison yields an empty set. Refreshing a golden file requires a review of the source and a plain-language reason for each changed relationship.

## Suites to add with the product

| Layer and owner | What runs | Passing evidence |
| --- | --- | --- |
| Unit and property tests · F02, F04, F05 | Node test runner for URL parsing, exclusion rules, symbol binding, traversal and graph diffs. Generate graphs with seeded cycles and disconnected nodes. | All expected nodes, edge kinds, ranges and shortest witnesses match. Reversing edges twice restores the original adjacency. Permuting input order leaves output stable. |
| Parser integration · F04–F05 | Actual pinned Tree-sitter grammars and resolver on the reference source. Enforce the production subprocess bounds. | Correct JS/JSX/TS/TSX ranges for Unicode and CRLF, parse errors isolated, ambiguous imports unresolved and timeout followed by a successful job. |
| Storage and job integration · F01, F03, F05 | Disposable PostgreSQL matching Compose. Run real migrations, transactions and multiple real worker processes with controlled clocks/barriers. | Simultaneous requests deduplicate. Expired lease replacement fences the old worker. Cancelling one subscriber preserves another. Failure after staging exposes zero partial snapshots. |
| Provider contracts · F02, F10–F12 | Deterministic GitHub HTTP responses at the transport boundary. Include pagination, truncated trees, deleted branch, rename, inaccessible fork, provider timeout and rate-limit reset. | Requests use the intended immutable SHA. Bounded retries honor provider timing. Missing and inaccessible repos share the same public response. Opt-in live smoke is reported independently. |
| Browser E2E · F06 onward | Playwright against a production Next.js build, actual indexer/parser, seeded GitHub transport and disposable PostgreSQL. | Paste URL, reload progress, search, use both directions, follow a pinned source link. Assert the href and SHA locally. Test stale layout messages, empty/partial/capped results and retry. |
| Feature contracts · F08–F13 | Table-driven finding, API, diff, contribution and tour fixtures plus browser journeys through each exposed view. | Cycles include self-loops, duplication verifies both token ranges, nested functions score separately, route methods bind to handlers and deleted edges use base evidence. Expired or revoked tours cannot be read. |
| Boundary and privacy regressions · F02 onward | Invalid URL shapes, invalid ranges, over-budget data, text escaping, session ownership, cache and visibility transitions. | No arbitrary outbound requests. Source never executes. Unauthorized cancellation/deletion fails. A public-to-private transition suppresses cached graph and tour data before serving it. Credentials and contributor emails are absent from traces. |

Run the normal install, lint, type-check, unit, PostgreSQL integration and production build on each relevant PR. Add blocking browser smoke at F06. Run all accepted journeys on the release candidate, including Chromium, Firefox and WebKit. Keep fork-PR CI credential-free. CI provisions its own test database with an isolated name. Fail fast on an unexpected external request. Opt-in live GitHub runs confirm current provider behavior separately and record only public IDs, SHAs and outcome.

### Running the GitHub adapter checks

`npm run test:github` replays public GitHub responses offline and verifies the exact request path, media type, credentials and redirect policy. The recording contains selected metadata, ref and tree fields from GitDaksh/unfold. The root and docs entries were sampled at commit `c4ac842181e2e12f72d9daf8395085146a55e646`. The tests introduce truncation, quota and invalid input independently. `npm run smoke:github` hits GitHub anonymously and verifies the Git object hash of the pinned README. Run it separately from CI so upstream availability cannot make the fixture suite intermittent. The browser tests exercise the same adapter through the inspector on desktop and mobile, including switching selection during a read and retrying a failed preview.

## Accessibility and visual review

In desktop Chromium and a narrow touch viewport, verify search → select → change direction → inspect source. Repeat via keyboard using only the HTML outline. Confirm logical reading order and names, visible focus, escape/return focus behavior, 200% zoom, 320 CSS pixel reflow and reduced-motion behavior. A graph is spatial; the list and details must expose the same relationships, depth and links. Run automated accessibility checks on loaded, error and empty views. Require zero serious or critical violations and a recorded manual screen reader pass for the core journey. Screenshots use the real fixture and include both widths. Document browser, viewport, build SHA and fixes.

## Performance protocol

The following numbers are release targets. F07 and F14 attach measurements with the tested SHA before anyone claims a result.

| Operation | Target at the reference workload | Measurement |
| --- | --- | --- |
| Index from a cold local cache | Complete the reference ~20,000-line JS/TS fixture in 120 s or less in each of five runs, with no cap reached. | Reset DB and blob cache per run. Time accepted request to sealed snapshot with a local recorded provider. Report real file, line, byte, node and edge counts and stage durations. |
| Open the first map | p95 ≤ 2 s from opening an existing snapshot to an actionable folder outline. | 30 fresh page loads on the reference machine. Use a local provider with a specified latency for the visibility call; record that latency. Capture the browser mark after the outline is usable. |
| Select a function and show neighbors | p95 ≤ 200 ms warm from input to visible first-hop results in the list and settled evidence panel. | Measure 100 selections across low- and high-degree nodes, alternating direction. Include server query, authorization, transport and UI commit. Record layout completion separately. |
| Bound a dense slice | At most 250 nodes and 600 edges per response, with an actionable truncation reason. | Query a generated high-fan-out fixture. Inspect response size, returned counts, truncation reason and input responsiveness during worker layout. |

F07 provides a deterministic generator with a fixed seed for the larger workload. Report generated source lines excluding blanks, actual graph density, hardware/OS, Node/browser/DB versions, process count and memory peak. Use a documented 4-vCPU, 8-GiB Linux reference allocation with one web process, one indexer and local PostgreSQL. Use nearest-rank p95, attach raw samples and distinguish cold from warm runs. Record real provider latency separately without mixing it into fixture-only indexing results. If budgets fail, keep the failing run, link the profile and retest the same input after fixing the bottleneck.

## CI failure and release evidence

Use separate jobs for independent layers as they arrive. A failure retains the seed, relevant request IDs, parser diagnostics, redacted process logs and a Playwright trace for up to seven days. Reproduce with the same input locally before changing assertions. Keep intermittent failures visible in the PR, including first-attempt outcomes. Document any deferred capability in the README and release notes.

For the candidate, restore PostgreSQL into an empty database, verify sealed snapshot counts and run the core journey. Re-index the same commit at a new analyzer version, keep the previous version readable, then roll web and worker back to the previous compatible release. Demonstrate expiry and deletion. Attach commands, revisions, results and the disposition of each milestone to the release PR. [Release criteria](roadmap.md)
