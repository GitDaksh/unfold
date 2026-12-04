# Unfold

Unfold is a planned open-source map for reading unfamiliar codebases. Start with a question about a function, follow its calls across files, then turn around and see which callers might be affected by a change. Every resolved connection should take you back to evidence at a specific commit.

**Project status — public repository inventories.** Open the web app to explore a real, bundled snapshot of Unfold, or choose **Open repository** and paste the root URL of a public GitHub repository. Select an entry to inspect it, choose **Explore folder** to drill down, or search paths across the repository. Choose **Preview source** on a regular file to read the first 40 lines (up to 12,000 characters), or **View on GitHub** to open the complete file at the displayed commit.

Map edges show directory containment. In the local Compose stack, opening a repository starts a durable import and takes you to a private status URL. Refresh or reopen it in the same browser to resume. The indexer publishes the pinned inventory to PostgreSQL. A web-only deployment uses the in-memory explorer. Function dependencies have a later milestone. The explorer recovers truncated or oversized recursive trees by reading up to 16 directories at the same revision. It shows the reason when a limit leaves coverage partial. Each tree response is capped at 4 MiB and the map at 2,000 entries. Source previews load on demand for UTF-8 files up to 1 MiB. GitHub’s unauthenticated rate limits apply.

## Run locally

From the repository root, with Docker Engine and Docker Compose v2 installed, run the following command.

```sh
docker compose up --build -d --wait
```

Compose starts PostgreSQL, applies the migrations and starts both application processes. Initial setup downloads the images and npm packages. Open the explorer at `http://127.0.0.1:3000/`. Check the running services with the following requests.

```sh
curl --fail http://127.0.0.1:3000/health/ready
curl --fail http://127.0.0.1:3100/health/ready
```

Each endpoint returns `{"status":"ready"}` with HTTP 200 once its process can read the expected schema. Each also exposes `/health/live`. Set `UNFOLD_WEB_PORT` or `UNFOLD_INDEXER_PORT` before startup if a port is occupied. Use `docker compose logs migrate web indexer` for startup diagnostics. Run `docker compose down` to stop the stack and retain local data.

Compose uses fixed local-development credentials, publishes application ports on loopback and keeps PostgreSQL on the Compose network. Only the migration service receives the database owner credential during normal application startup. Provision separate credentials and TLS settings for a hosted deployment.

## Start here

| To understand | Read |
| --- | --- |
| Who the product serves, the first supported syntax and the eight feature areas | [Product specification](docs/product.md) |
| How an import becomes an evidence-backed edge, what gets stored and where failures land | [Architecture and decisions](docs/architecture.md) |
| Which PR to open next, its dependencies and the release gates | [30-day roadmap](docs/roadmap.md) |
| How to prove a graph is correct, exercise the app and measure interaction time | [Testing strategy](docs/testing.md) |
| How to make and review changes | [Engineering instructions](AGENTS.md) |
| Which practices informed the design | [CodeShare benchmark review](docs/benchmark.md) |

## Verify this checkout

Install Node.js 24.22.3 with its bundled npm 11.19.1. With nvm installed, run the following from the repository root.

```sh
nvm install
nvm use
npm ci --ignore-scripts
npm run check
```

This checks Markdown links, lints runtime code and type-checks the storage package, indexer, Next.js routes and compiler contract. Run `npm run build` for production artifacts and `npm run test:stack` with Docker for the migration, outage and recovery tests. These checks require no GitHub token. On Windows, select the pinned Node version with your version manager and use the same npm commands.

Run `npm run test:github` for offline provider contracts. For a live, read-only GitHub check, run `npm run smoke:github`. It resolves Unfold’s current default branch, then fetches the README at a known public commit and checks its Git blob hash. It requires network access and available anonymous GitHub quota.

## Contributing

Start with a single PR from the roadmap. Branch from the default branch, include the acceptance evidence and request review. The repository ships three GitHub Actions checks, **Foundation checks**, **Runtime integration** and **Explorer browser tests**. Once they have run, a repository administrator can require them and require pull requests under **Settings → Rules → Rulesets** for the default branch.

Unfold uses the [MIT license](LICENSE).
