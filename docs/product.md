# Unfold product specification

## The first five minutes

A contributor reviewing a pricing change pastes a public GitHub repository URL. Unfold identifies the analyzed commit and opens a directory-level map. Searching for `normalizePrice` returns a qualified function and its file. Selecting **Dependencies** reveals what the function calls. Switching to **Potential impact** reveals the callers that rely on it. Opening a connection explains its direction, shows the source range and links to the pinned lines on GitHub.

For the review, the contributor can point to a path such as `checkout → quote → normalizePrice` and identify the files to inspect. An unresolved call on that path remains visible. This is a planned acceptance journey and uses the hand-authored fixture described in the testing strategy. [Testing strategy](testing.md)

## People and outcomes

| Reader | Decision they need to make | Evidence Unfold should provide |
| --- | --- | --- |
| First-time contributor | Which files should I read before my first change? | Directory overview, entry points and a short path between real files. |
| Developer joining a team | Where does this request go? | A discovered route, handler, outgoing calls and pinned source locations. |
| Maintainer reviewing a PR | What changed at the architecture boundary? | Added and removed edges across immutable revisions, potential callers and analysis gaps. |
| Student exploring a project | Can I explain this flow to someone else? | A keyboard-readable sequence of pinned stops that another reader can replay. |

## First release contract

Accept HTTPS root URLs for public repositories on github.com, optionally with a trailing slash or `.git`. Resolve the default branch to an immutable commit before analysis. The first language adapter handles tracked UTF-8 JavaScript, JSX, TypeScript and TSX files. Recognize repository-relative ESM imports, named and default exports, named re-exports, and direct calls to unambiguously bound named functions and function-valued constants. Record type-only imports separately. Support extensionless relative paths and directory indexes under the documented resolver order. Include other file types in inventory counts, with a reason for exclusion from semantic analysis.

The map starts with files and import edges. Drilling into a file exposes individual functions. Each function can be selected, including one with zero resolved edges. Supported call expressions get a destination and evidence. Dynamic dispatch, runtime-generated imports, wildcard re-export collisions, workspace aliases and higher-order calls outside this resolver produce a diagnostic or a visible coverage limitation. Framework support beyond the named adapters, private repositories, arbitrary Git hosts, runtime tracing and code modification belong to future releases.

## Feature acceptance

| Capability | User-visible contract | Acceptance example |
| --- | --- | --- |
| Architecture map | Group files by folder, expand one level, search by path or qualified name and inspect an import. Keep scope, SHA and coverage visible. | In the checkout fixture, expand pricing, select the alias import and open its exact source lines. A repository without supported files has an inventory and an explanation. |
| Function dependencies and blast radius | **Dependencies** follows resolved outgoing calls. **Potential impact** reverses them. A file-level selection traverses import edges in its own mode. Group function results by file, label direction and hop count, and expose a witness path. | The two-hop query on the leaf function returns its direct and transitive callers. Self-recursion terminates, duplicate paths count a function once and unresolved calls are disclosed. |
| Time machine | Choose two reachable commits, show their SHAs, changes in modules and dependency edges, and navigate to evidence on the corresponding side. | A refactor that moves an import displays one removed edge and one added edge. A deleted file opens against the older SHA. |
| Code health | Show strongly connected import groups, a defined branch-count complexity measure and repeated token runs with paired line ranges. Label each rule and its exclusions. | A real two-file cycle, a branching function and duplicated blocks all link to their evidence. Type-only imports can be viewed separately. |
| API explorer | First adapter recognizes Next.js App Router `app/**/route.{ts,js}` and `src/app/**/route.{ts,js}` with supported named HTTP-method exports. Link path, method and handler to the graph. | A `GET` export under `app/orders/[id]/route.ts` yields `GET /orders/[id]`. Unsupported route conventions appear in coverage details. |
| PR impact | Resolve a public GitHub PR to its merge base and head SHA, show edge/file deltas and let a reviewer trace potential callers. Include the observed revisions in every view. | A moving head creates a new comparison. A missing base, inaccessible fork or partial analysis yields an explicit unavailable or partial result. |
| Contributor map | Aggregate commit participation per path over a displayed first-parent window. Show raw counts, denominator and incomplete-history status. | Two authors who touch one file appear with their counted commits. Unmapped identities are aggregated. The UI labels the measure as historical participation. |
| Shareable maps | Publish a read-only, expiring tour with ordered stops on a public snapshot. Share preserves SHA, selection and direction. The creator can revoke it. | A fresh browser can replay the stops with the keyboard. Revocation or expiry makes the same URL unavailable on its next request. |

## Interaction and visual design

Use three stable surfaces on desktop. A searchable tree sits on the left, the map occupies the center, and a details panel shows the selected item, direction, neighbors and source evidence. Preserve selection while switching between map and list. Keep the active repository and short SHA in the header, with the full SHA available to copy. Search results include folder paths to disambiguate names.

Use a neutral, high-contrast canvas and a restrained accent for selection. Solid arrows indicate calls or imports with an explicit relationship label in details. Added and removed edges also carry a plus or minus glyph and text. Reserve motion for a user-initiated transition, respect reduced motion and keep node positions stable as details open. At narrow widths show one surface per tab with the selected item retained. Back restores context. Provide touch-sized controls, a visible focus ring and an ordinary HTML outline with equivalent navigation. Target WCAG 2.2 AA, including 200% zoom and reflow at 320 CSS pixels.

## Progress, failures and success

Display the actual import stage and discovered file counts. When upstream throttles, show when another attempt can run. When a repository is missing or inaccessible, show the same actionable message. Show skipped files and unresolved edges even on a successful import. A cap returns a truncation reason and a narrower next query. Keep the last sealed snapshot usable during a failed refresh, subject to current visibility.

A release candidate must pass the first-five-minutes journey on the committed fixture. Ask three first-time readers to locate a named function, identify one caller and open the evidence without guidance. Target two successful readers within five minutes each. Record the task, observed times, wrong turns and resulting changes. These are evaluation targets. The roadmap distinguishes the release-critical path from features that can ship independently. [Release gates](roadmap.md) · [Performance and accessibility protocols](testing.md)
