# Unfold

Unfold is a planned open-source map for reading unfamiliar codebases. Start with a question about a function, follow its calls across files, then turn around and see which callers might be affected by a change. Every resolved connection should take you back to evidence at a specific commit.

**Project status — engineering foundation.** This checkout contains the product design, architecture, 30-day delivery plan, contributor instructions and executable repository checks. The first product milestone will index public JavaScript and TypeScript repositories on GitHub.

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

The check lints Markdown, validates local document links and compiles the strict TypeScript contract in memory. Installation needs the npm registry. Checks run locally after installation and require neither a GitHub token nor a database. Use the same commands on Windows after selecting the pinned Node version with your version manager.

## Contributing

Start with a single PR from the roadmap. Branch from the default branch, include the acceptance evidence and request review. The repository ships the GitHub Actions check named **Foundation checks**. Once it has run, a repository administrator can require it and require pull requests under **Settings → Rules → Rulesets** for the default branch.

Unfold uses the [MIT license](LICENSE).
