# OpenContrib Scout

**English** · [简体中文](README.zh-CN.md) · [中文使用指南](docs/workflows.zh-CN.md) · [Developer guide](docs/workflows.md)

**A read-only repository agent for open-source contributors. Find an issue, ask questions about the code, and inspect the evidence behind each answer.**

![Find an issue, check for overlap, inspect code and review a contribution plan](docs/maps/overview-en.svg)

[Run locally](#run-locally) and open **项目图解 → English** for five interactive maps. Select a branch for a worked example and its source file. You can also explore the bundled Express replay without a model or account.

> Local prototype. GitHub supplies public repository data. Optional Ollama models run on the API host. The agent cannot execute repository code, edit files or create pull requests.

## Stack and architecture

Scout can search by keyword and [save plans](server/store.ts) to `.data/plans.json` without a model or database server. Enable Ollama for hybrid retrieval and generated answers. You can also route generation to an OpenAI-compatible endpoint.

| Area | Technologies | What they do |
| --- | --- | --- |
| Web and API | React 18, TypeScript, Vite, Node.js, Express 5, Zod | The [API](server/index.ts) validates requests and reads GitHub data. The [Q&A panel](src/ui/AgentPanel.tsx) shows source lines, tool timings and past runs. |
| Code index | Git, TypeScript Compiler API | The [AST parser](server/rag/symbols.ts) locates JS and TS declarations. The [indexer](server/rag/repository.ts) records call sites and reuses unchanged files by blob ID. |
| Code RAG | BM25, optional MiniLM embeddings, reciprocal rank fusion (RRF) | The [retriever](server/rag/retrieve.ts) combines keyword and semantic rankings and selects up to three passages for the model. |
| Agent | Ollama, Qwen3, OpenAI-compatible API | The [agent loop](server/rag/agent.ts) allows one follow-up search, checks quotes against the source and saves checkpoints for retries. |
| Storage | Local JSON or PostgreSQL with pgvector, optional Redis | The [database adapter](server/rag/storage.ts) stores plans and scores candidate vectors by cosine similarity. Redis caches embeddings. |
| Tool integration | MCP TypeScript SDK, stdio | The [MCP server](server/mcp.ts) exposes read-only tools for file search, reference lookup and line reading. |
| Testing and evaluation | Vitest, Playwright, GitHub Actions | [Agent tests](server/rag/agent.test.ts) cover retries and search limits. [Browser tests](e2e/workflow.spec.ts) check history after refresh. [PR replay](server/replay.ts) measures file ranking with Recall@5 and MRR@5. |

## Repository indexing and historical replay

Scout ranked files against eight historical Express changes using each merge title and the source tree immediately before the change. Six cases found a relevant file in the first five. Macro Recall@5 was **0.750** and MRR@5 was **0.494**. [Inspect the predictions, misses and commits](docs/express-replay.json) or [reproduce the experiment](docs/workflows.md).

![Express title-to-file evaluation, including the two misses](docs/maps/replay-en.svg)

<details>
<summary>See a missed change and the indexed file search</summary>

![Express replay showing a missed change and the indexed file search](docs/lab.png)

</details>

[Developer guide](docs/workflows.md) covers incremental indexing, the local MCP server, PostgreSQL and pgvector, Redis, provider settings, checkpoint recovery, Forge handoff and isolated patch tests.

## Repository Q&A

![Code RAG combines source structure, keywords and optional vectors](docs/maps/retrieval-en.svg)

In [floor/material #1410](https://github.com/floor/material/issues/1410), the task mentions two navigation labels. Asking for their defaults retrieved [the component config](https://github.com/floor/material/blob/main/src/components/navigation-rail/config.ts) and the strings `Expand navigation` and `Collapse navigation`. A matching PR title mentions the same identifiers but omits both values. Restricting which questions can retrieve PR titles avoids citing that title as evidence for a code default.

<details>
<summary>See repository Q&A, discovery and mobile screenshots</summary>

![Repository Q&A with a source citation, hybrid ranking scores and tool timings](docs/rag-preview.png)

![OpenContrib Scout desktop discovery workspace](docs/desktop-preview.png)

Responsive mobile layout

<img src="docs/mobile-preview.png" width="340" alt="OpenContrib Scout mobile discovery workspace" />

Read-only repository research and evidence trace

![OpenContrib Scout repository research plan](docs/research-preview.png)

</details>

## Why this project

Forge is a project-aware coding assistant. OpenContrib Scout explores a different slice of the developer workflow: **contribution discovery and preparation across projects**. The hard product problem is choosing a task that is both useful and actionable, then making the handoff from discovery to a verified contribution legible. A `good first issue` label alone is not enough, so recommendations expose their public signals and uncertainty.

The web app and MCP server are read-only with respect to source repositories. A separate local CLI previews a supplied patch and requires its review digest before running tests in Docker.

## Current workflow

1. Search open, unassigned GitHub issues tagged `good first issue` or `help wanted`.
2. Filter the search by language, keywords, and repository star threshold to focus on higher-impact projects.
3. Review a transparent heuristic score based on labels, recency, discussion volume, issue-description detail, and whether the title suggests a concrete change.
4. Run a read-only repository scout that refreshes the issue, checks repository status, searches contribution-guide and related source/test paths, and checks open pull requests for likely overlap.
5. Review a saved tool trace, cited evidence, and risk warnings. Follow the persistent contribution checklist and mark preparation steps complete.

The repository star filter is a GitHub search qualifier. It narrows the candidate pool by repository popularity, while the issue score itself stays focused on task recency, labels, discussion, and description signals.

The score is a sorting aid, not a claim that maintainers have confirmed an issue is available. Each plan asks the contributor to check for existing work and read repository contribution guidelines.

Issue ranking and planning use deterministic rules. In **仓库问答**, the optional model can answer, request one more retrieval with additional keywords, or abstain. Possible duplicate PRs are ranked by keyword overlap and need human review.

## How the agent decides

With generation enabled, Scout retrieves evidence and saves a checkpoint before each model call. The model can answer, search once more or abstain.

![Repository Q&A checks quotations before showing an answer. Failed calls retain a checkpoint. A failed citation check returns only excerpts.](docs/maps/decision-en.svg)

The dashed arrow marks a manual retry. Select the same model and resume from the checkpoint to reuse the retrieved passages. [Decision mind map](docs/maps/agent-en.svg) · [Agent loop](server/rag/agent.ts)

## Run locally

Use Git, Node.js 24 and npm.

```bash
git clone https://github.com/z-y-m-123/open-contrib-scout.git
cd open-contrib-scout
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The web app proxies `/api` to the local Express server at port `8791`.

For hybrid retrieval and generation, start [Ollama](https://ollama.com/) locally and install both models.

```bash
ollama pull all-minilm:22m
ollama pull qwen3:0.6b
```

Create a contribution plan and open **向仓库提问**. Try asking about a named symbol from the issue. The model checkbox is on by default in the UI. Turning it off uses keyword retrieval alone. If Ollama is unavailable, the UI displays a warning and any retrieved passages. Settings in `.env.example` let you select other installed models that support the same interfaces.

### Code navigation

For TypeScript and JavaScript files, the server uses the TypeScript compiler API to identify top-level declarations and class methods. A query such as `Where is createBaseConfig defined in the source?` gives extra weight to chunks containing the declaration. Expand a result to jump directly to the symbol's GitHub line range. A [local repository index](docs/workflows.md#code-search-and-replay) can add up to four files and help find possible callers by name. Imports and dynamic dispatch remain unresolved.

### Retrieval and evaluation

1. Each request uses the saved issue and up to five related PR titles. For questions about overlapping work, only those saved titles are searched. Other questions can read a guide or README and up to three files, prioritizing paths in the issue. Files come from the current default branch recorded in the plan. A branch link may move after retrieval.
2. Each file contributes up to 24 chunks of at most 720 characters and 18 lines, with two lines of overlap for longer chunks. Long lines are truncated. The server caches up to 512 embedding vectors in memory. Retrieval uses BM25 with bilingual query expansion, optional cosine similarity, reciprocal rank fusion and source and command heuristics.
3. The model sees up to three passages. The server validates structured decisions, checks the cited span against source text and checks selected quoted values and identifiers. Unsupported outputs fall back to extracts. Exact matches alone cannot prove the answer follows from the text.
4. The last eight runs per plan include source excerpts, queries, responses and tool timings in local plaintext. The model receives no GitHub token. Use public data only. Selecting a configured external provider sends your question and retrieved passages to that endpoint.

Run the [retriever evaluation](server/rag/evaluate.ts) with `npm run eval:rag` or add `-- --hybrid` to compare both configurations with Ollama.

| Retriever | Recall@3 | MRR@3 | Empty results on unanswerable queries |
| --- | ---: | ---: | ---: |
| BM25 + rules | 11/12 | 0.917 | 4/4 |
| Same + all-minilm:22m and rank fusion | 11/12 | 0.917 | 4/4 |

This synthetic regression set uses ten short documents, twelve queries with a single relevant document each and four negatives. With declaration-aware ranking enabled, both configurations tied. Both missed “assistive technology for visually impaired users” when the document described screen readers. The comparison measures retrieval on this fixture only. It excludes repository file selection, answer correctness and model abstention.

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
| `GET` | `/api/models` | List configured chat model names |
| `GET` | `/api/replay` | Read the bundled Express replay |
| `POST` | `/api/index/search` | Search a local index by repository and query |
| `POST` | `/api/plans/:id/forge` | Ask local Forge for a draft using a saved run ID |
| `GET` | `/api/issues?q=&language=&minStars=` | Search and score public issues with an optional repository-star threshold |
| `GET` | `/api/plans` | List local contribution plans |
| `POST` | `/api/plans` | Run read-only repository research and save a validated plan |
| `POST` | `/api/plans/:id/ask` | Send `{"question":"How do I run tests?","localModel":true}` and receive the updated plan with its newest run first. API requests default to retrieval only. |
| `PATCH` | `/api/plans/:id/steps/:index` | Update a checklist step |

## Product boundaries and safety

![Local plans, optional storage services, chat providers and connected tools](docs/maps/services-en.svg)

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
- [x] Generation checkpoints and resumable model requests
- [x] Local model, bounded follow-up retrieval and citation validation
- [ ] User approval gate before creating a local isolated worktree
- [x] Opt-in Docker tests with time, network and resource limits
- [ ] Human-reviewed diff before any remote write or PR creation

### Evaluation

- [ ] Curated issue set labeled for availability, specificity, and beginner fit
- [ ] Ranking precision@k and stale-issue false-positive tracking
- [ ] Plan usefulness review against completed real contributions
- [x] Retrieval fixtures and workflow regression tests

## Product research notes

The existing ecosystem has useful discovery indexes and educational contribution guides, including [Up For Grabs](https://up-for-grabs.net/), [CodeTriage](https://www.codetriage.com/), and [First Contributions](https://firstcontributions.github.io/). OpenContrib Scout should complement these resources with a personalized, evidence-carrying preparation workflow rather than recreate a directory of tagged issues.

The GitHub API's public issue search is the live data source for the prototype. See [GitHub issue and pull request search](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests) and [GitHub search syntax](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests).

## License

MIT. See [LICENSE](./LICENSE).

