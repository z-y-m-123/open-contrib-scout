# Repository workflow

[中文使用指南](workflows.zh-CN.md) · [English overview](../README.md)

Use Node 24, Git and `npm ci`. Start the API and web app with `npm run dev`. Open **仓库问答** to inspect the historical replay even before creating a plan.

## Code search and replay

```sh
git clone --no-checkout https://github.com/expressjs/express.git .data/express
npm run index:code -- expressjs/express .data/express
npm run eval:pr -- .data/express
```

Index a local Git directory with the repository name, path and optional commit. Repeating the index reuses parsed files by path and blob SHA. Deleted paths disappear. It skips generated directories, minified JS, files over 200 KB and files beyond 1,500 entries or 12 MB total. Public source text is stored in ignored local JSON. Only index public repositories intended for local tool access.

Try the exact symbol `render` in **代码索引**. Calls are matched by final identifier. Common names can collide. Imports, aliases and dynamic dispatch are unresolved. Q&A adds up to four files from a matching index and links them to the indexed commit. Live GitHub evidence may differ.

The [replay](../server/replay.ts) uses eight selected Express squash commits. It removes PR numbers from subjects, ranks the first parent's JS/TS files, then reads the diff for JS targets. Recall averages the fraction of targets recovered per case. Reciprocal rank uses the first hit, with zero for misses. Subjects may contain implementation hints. Cases #7366 and #7112 missed all targets. This small retrospective study measures file localization only.

## Models and recovery

![Answers, one extra search, abstention and resuming generation](maps/agent-en.svg)

Ollama runs local generation and embeddings. To enable an alternative chat provider, set SCOUT_CHAT_URL to its API base including any version path, SCOUT_CHAT_MODEL to its deployment ID and SCOUT_CHAT_KEY if needed. Select a Qwen or DeepSeek deployment supporting compatible chat completions and JSON object output. Selecting this provider in the UI sends the question and up to three snippets to that endpoint. Embeddings remain local.

After retrieval, the agent can answer, abstain or request one more search. The checkpoint stores hits, scope, query, usage and round before generation. After a model failure or process restart use **从检查点恢复** with the same model. A new question supersedes the checkpoint. Resuming reissues generation and may incur another charge. Use **历史记录** for saved traces, latency, reported generation tokens, warnings and evidence. Embeddings and unreported usage are excluded. Use a single API process.

## Storage

![Where plans, vectors and model context go](maps/services-en.svg)

JSON is the default. For Compose set SCOUT_DB_PASSWORD in the ignored .env file to a unique URL-safe password. Start the services with `docker compose up -d`. Set SCOUT_DATABASE_URL to the PostgreSQL connection URI for user and database scout on loopback port 55432. Set SCOUT_REDIS_URL to redis://127.0.0.1:56379 and restart the API. This selects a separate store and leaves JSON plans intact.

PostgreSQL holds plans, checkpoints and vectors keyed by model and content hash. pgvector computes exact cosine similarity over selected passages. Redis caches embeddings for an hour and can be omitted. Set SCOUT_TEST_DB and optionally SCOUT_TEST_REDIS to disposable services for integration tests. Stop the containers with `docker compose stop`.

## MCP

Point a stdio client at `node --import tsx server/mcp.ts` with the Scout checkout as its working directory. All tools take a repo argument in owner/name format.

| Tool | Additional arguments | Result |
| --- | --- | --- |
| search_files | query | Top ten ranked paths |
| find_references | symbol | Definitions and possible callers |
| read_lines | path, start | Up to 50 lines from an indexed file |

## Forge and patch review

Start [Forge](https://github.com/z-y-m-123/forge-agent-harness) on port 8787 and Ollama on 11434. Use **发送到本机 Forge** in a saved run to send the task and links to Forge's NDJSON endpoint. The adapter requests a local model and keeps approval off. Review the returned draft.

For a supplied patch against HEAD in a trusted Git checkout, preview it with `npm run review -- /path/to/repo /path/to/change.patch`. The CLI applies the patch to a temporary Git index and leaves working files and the staging area intact. After review append the displayed digest to the same command to run tests. The digest binds the patch and HEAD and serves as a confirmation step.

Only dependency-free Node tests are supported. Docker runs the reviewed Git tree with no network or host mounts, a read-only root, a 96 MB temporary filesystem, one CPU, 512 MB RAM, 64 processes and a 60 second timeout. No package installation, patch generation or remote writes occur. Use trusted projects only. Docker is not a complete isolation boundary for hostile code.
