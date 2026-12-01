# What Unfold takes from CodeShare

We reviewed GitDaksh/codeshare at commit `aa3a40550716e5a10481e2bd896a4d6de512dfbb`. The comparison concerns repository artifacts. The live service and its performance were outside this review.

| Observed in the benchmark | How Unfold will use it | Where to verify |
| --- | --- | --- |
| The README gives a short, reproducible two-window tour, a mobile view and explicit limitations. | At release, publish a three-step tour on a pinned public fixture, including the exact caller path, a narrow-screen screenshot and a known unresolved edge. | [CodeShare README](https://github.com/GitDaksh/codeshare/blob/aa3a40550716e5a10481e2bd896a4d6de512dfbb/README.md) |
| The shared-editing decision records the data flow, limits, reconnect behavior and storage cost. | Document snapshot publication, retry ownership, edge provenance and their trade-offs before building the indexer. | [Yjs decision record](https://github.com/GitDaksh/codeshare/blob/aa3a40550716e5a10481e2bd896a4d6de512dfbb/docs/decisions/0001-shared-editing-with-yjs.md) |
| CI separates client, server and browser jobs. Database integration uses a disposable service. Failed browser runs retain artifacts. | Exercise parser resolution against fixture source, persistence against PostgreSQL and navigation through the production web build. Keep redacted traces for failed browser runs. | [CI definition](https://github.com/GitDaksh/codeshare/blob/aa3a40550716e5a10481e2bd896a4d6de512dfbb/.github/workflows/ci.yml) |
| The browser-test guide identifies the replaced identity boundary and describes the multi-user journeys it exercises. | Name the GitHub transport as the deterministic substitute in CI and document precisely which real services run. Use a separate opt-in provider smoke test. | [Browser-test guide](https://github.com/GitDaksh/codeshare/blob/aa3a40550716e5a10481e2bd896a4d6de512dfbb/e2e/README.md) |
