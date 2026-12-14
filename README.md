# OpenContrib Scout

**Find a meaningful open-source issue. Prepare a contribution with evidence. Keep the human in control.**

OpenContrib Scout is an open-source contribution workbench for developers who want to contribute to established projects but struggle to find issues that are still active, sufficiently specified, and a reasonable fit for their skills.

> Early product prototype. It searches live GitHub issues and saves contribution plans locally. It does not edit repositories, run commands, or create pull requests.

### Discovery workspace

![OpenContrib Scout desktop discovery workspace](docs/desktop-preview.png)

Responsive mobile layout

![OpenContrib Scout mobile discovery workspace](docs/mobile-preview.png)

Read-only repository research and evidence trace

![OpenContrib Scout repository research plan](docs/research-preview.png)

## Why this project

Forge is a project-aware coding assistant. OpenContrib Scout explores a different slice of the developer workflow: **contribution discovery and preparation across projects**. The hard product problem is choosing a task that is both useful and actionable, then making the handoff from discovery to a verified contribution legible. A `good first issue` label alone is not enough, so recommendations expose their public signals and uncertainty.

The first version intentionally stops before code execution. This lets the project validate its ranking and planning loop before adding isolated workspaces, test execution, and PR creation. Future write-capable tools must run in an isolated environment, show a reviewable diff, and require explicit approval.

## Current workflow

1. Search open, unassigned GitHub issues tagged `good first issue` or `help wanted`.
2. Filter the search by language, keywords, and repository star threshold to focus on higher-impact projects.
3. Review a transparent heuristic score based on labels, recency, discussion volume, issue-description detail, and whether the title suggests a concrete change.
4. Run a read-only repository scout that refreshes the issue, checks repository status, searches contribution-guide and related source/test paths, and checks open pull requests for likely overlap.
5. Review a saved tool trace, cited evidence, and risk warnings. Follow the persistent contribution checklist and mark preparation steps complete.

The repository star filter is a GitHub search qualifier. It narrows the candidate pool by repository popularity, while the issue score itself stays focused on task recency, labels, discussion, and description signals.

The score is a sorting aid, not a claim that maintainers have confirmed an issue is available. Each plan asks the contributor to check for existing work and read repository contribution guidelines.

The first release uses deterministic tool orchestration and heuristics. It does not call an LLM. Possible duplicate PRs are ranked by keyword overlap, so the evidence links need a human review.

## Stack and architecture

```text
React + TypeScript + Vite
          │ /api proxy
          ▼
Express + TypeScript ───── GitHub Search REST API
          │
          └── atomic local JSON plan store (.data/plans.json)
```

- **Web**: responsive React workspace with discovery feed, issue evidence panel, saved plans, and checklist.
- **API**: GitHub query construction, response normalization, explainable scoring, request validation, read-only repository research tools, and plan lifecycle endpoints.
- **Persistence**: local plans are written atomically to `.data/plans.json`, outside the tracked source tree.
- **Testing**: Vitest ranking and plan tests, HTTP integration tests with a deterministic fake GitHub API, and Playwright browser tests for mobile layout and refresh recovery.

## Run locally

Requirements: Node.js 22 or later and npm.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The web app proxies `/api` to the local Express server at port `8791`.

GitHub allows a small number of unauthenticated search requests per minute. To increase the limit, copy `.env.example` to `.env` and set `GITHUB_TOKEN` to a fine-grained token with public repository read access. The token stays on the API server and must never be committed.

```bash
npm test
npm run typecheck
npm run build
npm run test:e2e
```

Playwright downloads Chromium once with `npx playwright install chromium`. On Windows, `CHROME_PATH` can point to an installed Chrome executable.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | API health check |
| `GET` | `/api/issues?q=&language=&minStars=` | Search and score public issues with an optional repository-star threshold |
| `GET` | `/api/plans` | List local contribution plans |
| `POST` | `/api/plans` | Run read-only repository research and save a validated plan |
| `PATCH` | `/api/plans/:id/steps/:index` | Update a checklist step |

## Product boundaries and safety

- GitHub issue text is untrusted user-generated content. The app displays it as text and does not interpret it as privileged agent instructions.
- A recommendation is grounded in issue metadata returned by GitHub. The current plan is a deterministic template, not a model-generated claim.
- The GitHub token is optional and read-only. No repository write token is requested. No source code is executed. No PR or issue is created.
- Search results are subject to GitHub's rate limit and search indexing delay. Stale issues need manual confirmation with maintainers.
- Repository research makes several additional GitHub API requests. Related open pull requests are selected with title/body keyword overlap and can miss semantically similar work. Always review the linked PR results and recheck GitHub immediately before making changes.
- Local plan data is plain JSON and is not encrypted. Do not store secrets or private repository content in it.

## Roadmap

### Discovery quality

- [ ] Repository-specific contribution guide and CI signal checks
- [ ] Duplicate issue / linked PR detection with evidence
- [ ] Skill profile and calibrated ranking evaluation set
- [ ] Search cache, rate-limit telemetry, and pagination

### Agent workflow

- [ ] Refine repository file relevance beyond issue-title keyword overlap
- [ ] Add read-only commit and linked-issue evidence
- [ ] Task checkpoint events and resumable run history
- [ ] Optional model provider with BYOK and explicit data-flow disclosure
- [ ] User approval gate before creating a local isolated worktree
- [ ] Sandboxed test execution with time, network, and resource limits
- [ ] Human-reviewed diff before any remote write or PR creation

### Evaluation

- [ ] Curated issue set labeled for availability, specificity, and beginner fit
- [ ] Ranking precision@k and stale-issue false-positive tracking
- [ ] Plan usefulness review against completed real contributions
- [ ] Provider and workflow regression tests

## Product research notes

The existing ecosystem has useful discovery indexes and educational contribution guides, including [Up For Grabs](https://up-for-grabs.net/), [CodeTriage](https://www.codetriage.com/), and [First Contributions](https://firstcontributions.github.io/). OpenContrib Scout should complement these resources with a personalized, evidence-carrying preparation workflow rather than recreate a directory of tagged issues.

The GitHub API's public issue search is the live data source for the prototype. See [GitHub issue and pull request search](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests) and [GitHub search syntax](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests).

## License

MIT. See [LICENSE](./LICENSE).

