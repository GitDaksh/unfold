# Working on Unfold

These instructions apply throughout the repository. Read the current branch, working tree, local instructions and relevant specification before editing. Preserve existing work. The README describes what can run today and the roadmap describes planned work. [README](README.md) · [Roadmap](docs/roadmap.md)

## Change workflow

1. Identify the assigned roadmap PR, its prerequisites and the observable acceptance criterion. Limit changes to that scope. If an assumption changes the release contract, capture the decision in the same review.
2. Branch from the current default branch. Use a short subject that specifies the outcome. Open a pull request even for the first feature. All merges to the default branch go through review.
3. Keep pure analysis and graph logic independent from Next.js, GitHub clients and PostgreSQL. Add a module when its first caller lands. Validate external data at the boundary and use the shared strict TypeScript configuration for each TS workspace.
4. Implement the normal entry point and its empty, partial and failure paths. Protect existing snapshots across retries, concurrent requests, cancellations and tool upgrades. Include forward migration and recovery evidence with persisted format changes.
5. Run the checks for the changed layer and the repository checks. Fix failures and report exact commands, the tested revision and any gaps. A missing secret or broken fixture must surface as an error in any suite that requires it.
6. Update the relevant product, architecture, test or setup document when its contract changes. Describe significant decisions with the constraint, choice, cost and revisit condition.
7. Fill out the PR template with a summary, acceptance evidence, risk and limitations. Use screenshots or traces from the actual revision and measured data for performance claims. After opening, inspect CI and repair failures on the topic branch.

## Engineering boundaries

- Keep imports, calls and potential impact distinct. A resolved relationship requires a supported resolver rule and a source range at an immutable revision. Expose ambiguity and truncation to users.
- Treat all repository contents as untrusted data. Restrict outbound requests to the GitHub integration, bound requests and memory, and keep server credentials out of clients, logs, fixtures and artifacts. Process source without executing repository scripts, plugins or builds.
- Implement analysis locally with open-source tooling. Each required path must work without a paid AI API. Keep dependencies pinned through the lockfile and explain a new runtime service in the architecture document.
- Make each interactive graph operation reachable with a keyboard and a text view. Review loading, empty, error, narrow-screen and reduced-motion behavior in the feature PR.
- Keep fixture inputs and expected graph answers under independent review. A change to the oracle needs an explanation tied to source evidence. Use real storage and the real parser for integration tests and a deterministic GitHub transport at the network boundary.

## Commands and review evidence

Run `npm ci --ignore-scripts` after checkout or a lockfile change, then `npm run check`. Run `npm run lint`, `npm run test:links` or `npm run typecheck` to isolate failures. For runtime changes also run `npm run build` and `npm run test:stack` with Docker. The stack test owns its disposable Compose project. Add browser coverage with the first interactive feature. Keep this section and the README current as commands land. [Testing strategy](docs/testing.md)
