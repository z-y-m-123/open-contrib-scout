import "dotenv/config";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { resolve } from "node:path";
import { z } from "zod";
import { createPlan } from "./plan.js";
import { preview } from "./forge.js";
import { loadIndex, rankFiles, references } from "./rag/repository.js";
import replay from "../docs/express-replay.json";
import { ask } from "./rag/agent.js";
import { ollama, compatible, type Models } from "./rag/ollama.js";
import { Database } from "./rag/storage.js";
import { researchRepositoryIssue } from "./research.js";
import { rankIssues, type ScorableIssue } from "./scoring.js";
import { JsonPlanStore, type PlanStore } from "./store.js";

export interface ServerOptions {
  models?: Models;
  store?: PlanStore;
  fetcher?: typeof fetch;
  token?: string;
}

export function createServer(options: ServerOptions = {}) {
  const app = express();
  const db =
    !options.store && process.env.SCOUT_DATABASE_URL
      ? new Database(
          process.env.SCOUT_DATABASE_URL,
          process.env.SCOUT_REDIS_URL,
        )
      : undefined;
  const store =
    options.store ?? db ?? new JsonPlanStore(process.env.PLAN_STORE_PATH);
  const fetcher = options.fetcher ?? fetch;
  const token = options.token ?? process.env.GITHUB_TOKEN;

  app.use(cors({ origin: ["http://127.0.0.1:5173", "http://localhost:5173"] }));
  app.use(express.json({ limit: "128kb" }));

  app.get("/api/health", (_req, res) =>
    res.json({ status: "ok", service: "open-contrib-scout-api" }),
  );

  app.get("/api/issues", async (req, res, next) => {
    try {
      const query =
        typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
      const language =
        typeof req.query.language === "string"
          ? req.query.language.trim().slice(0, 32)
          : "";
      const requestedStars =
        typeof req.query.minStars === "string" ? Number(req.query.minStars) : 0;
      const minStars =
        Number.isInteger(requestedStars) &&
        requestedStars >= 0 &&
        requestedStars <= 1_000_000
          ? requestedStars
          : 0;
      const terms = [
        "is:issue",
        "is:open",
        "no:assignee",
        "archived:false",
        'label:"good first issue","help wanted"',
      ];
      if (query) terms.push(query);
      if (language) terms.push(`language:${language}`);
      if (minStars > 0) terms.push(`stars:>=${minStars}`);
      const params = new URLSearchParams({
        q: terms.join(" "),
        sort: "updated",
        order: "desc",
        per_page: "100",
      });
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "OpenContribScout/0.1",
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetcher(
        `https://api.github.com/search/issues?${params}`,
        { headers, signal: AbortSignal.timeout(10_000) },
      );
      if (!response.ok) {
        const reset = response.headers.get("x-ratelimit-reset");
        const error = new Error(
          response.status === 403 || response.status === 429
            ? `GitHub search rate limit reached${reset ? `. Try again after ${new Date(Number(reset) * 1000).toLocaleTimeString("zh-CN")}` : ""}. Add GITHUB_TOKEN for a higher limit.`
            : response.status === 422
              ? "GitHub rejected the search query. Try a shorter keyword."
              : `GitHub API returned ${response.status}`,
        );
        Object.assign(error, {
          status:
            response.status === 403 || response.status === 429
              ? 429
              : response.status === 422
                ? 400
                : 502,
        });
        throw error;
      }
      const payload = (await response.json()) as {
        items?: ScorableIssue[];
        total_count?: number;
      };
      const issues = rankIssues(payload.items ?? [], {
        limit: 24,
        maxPerRepository: 2,
      });
      res.json({
        issues,
        total: payload.total_count ?? issues.length,
        source: "GitHub Search API",
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/plans", async (_req, res, next) => {
    try {
      res.json({ plans: await store.list() });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/plans", async (req, res, next) => {
    try {
      const input = z
        .object({
          issue: z.object({
            id: z.number(),
            number: z.number().int().positive(),
            title: z.string().min(1).max(500),
            body: z.string().max(40_000),
            url: z.string().url(),
            repo: z.string().min(1).max(200),
            repoUrl: z.string().url(),
            author: z.string(),
            createdAt: z.string(),
            updatedAt: z.string(),
            comments: z.number().int().nonnegative(),
            labels: z.array(z.string()).max(50),
            language: z.string().nullable(),
            score: z.number().min(0).max(100),
            reasons: z.array(z.string()).max(20),
          }),
          skill: z.string().max(80).optional(),
          goal: z.string().max(500).optional(),
        })
        .parse(req.body);
      const basePlan = createPlan(input.issue, {
        skill: input.skill ?? "",
        goal: input.goal ?? "",
      });
      let plan = basePlan;
      try {
        const research = await researchRepositoryIssue(input.issue, {
          token,
          fetcher,
        });
        plan = {
          ...basePlan,
          research,
          evidence: [...basePlan.evidence, ...research.evidence],
          warnings: [...basePlan.warnings, ...research.warnings],
        };
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : "Unknown research error";
        plan = {
          ...basePlan,
          warnings: [
            ...basePlan.warnings,
            `仓库侦察未能完成，计划仍已保存。${detail}`,
          ],
        };
      }
      await store.put(plan);
      res.status(201).json({ plan });
    } catch (error) {
      next(error);
    }
  });

  const running = new Set<string>();
  app.get("/api/replay", (_req, res) => res.json(replay));
  app.post("/api/index/search", async (req, res) => {
    const { repo, query } = z
      .object({
        repo: z
          .string()
          .max(180)
          .regex(/^[\w.-]+\/[\w.-]+$/),
        query: z.string().trim().min(1).max(320),
      })
      .parse(req.body);
    const s = await loadIndex(repo);
    if (!s)
      return res
        .status(404)
        .json({ error: "请先用 index:code 建立该仓库的本地索引" });
    res.json({
      commit: s.commit,
      files: s.files.length,
      reused: s.reused,
      skipped: s.skipped,
      results: rankFiles(s, query)
        .slice(0, 5)
        .map(({ file, score }) => ({ name: file.name, score })),
      references: references(s, query).slice(0, 50),
    });
  });
  app.post("/api/plans/:id/forge", async (req, res) => {
    const { runId } = z.object({ runId: z.string().uuid() }).parse(req.body);
    const plan = await store.get(req.params.id);
    const run = plan?.runs?.find((r) => r.id === runId);
    if (!plan || !run) return res.status(404).json({ error: "Run not found" });
    try {
      res.json(await preview(plan.issue, run));
    } catch {
      res
        .status(502)
        .json({ error: "请先启动本机 Forge API（8787）和 Ollama。" });
    }
  });
  const provider = options.models ?? ollama();
  const models = db ? db.persistent(provider) : provider;
  const remote =
    process.env.SCOUT_CHAT_URL && process.env.SCOUT_CHAT_MODEL
      ? compatible(
          models,
          process.env.SCOUT_CHAT_URL,
          process.env.SCOUT_CHAT_MODEL,
          process.env.SCOUT_CHAT_KEY ?? "",
        )
      : undefined;
  app.get("/api/models", (_req, res) =>
    res.json({ local: models.model, remote: remote?.model }),
  );
  app.post("/api/plans/:id/ask", async (req, res) => {
    const { question, localModel, external, resume } = z
      .object({
        question: z.string().trim().min(2).max(320),
        localModel: z.boolean().default(false),
        external: z.boolean().default(false),
        resume: z.boolean().default(false),
      })
      .strict()
      .parse(req.body);
    const plan = await store.get(req.params.id);
    if (!plan) return res.status(404).json({ error: "Plan not found" });
    const selected = external ? remote : localModel ? models : undefined;
    if (external && !remote)
      return res.status(400).json({ error: "未配置兼容模型" });
    if (
      resume &&
      (!plan.checkpoint ||
        plan.checkpoint.model !== selected?.model ||
        question !== plan.checkpoint.question)
    )
      return res.status(409).json({ error: "请选择与检查点相同的模型和问题" });
    if (running.has(plan.id))
      return res.status(409).json({ error: "该计划正在检索，请稍后再试。" });
    running.add(plan.id);
    try {
      const run = await ask(plan, question, {
        fetcher,
        token,
        models: selected,
        resume: resume ? plan.checkpoint : undefined,
        save: async (checkpoint) => {
          const current = await store.get(plan.id);
          if (current) await store.put({ ...current, checkpoint });
        },
      });
      const latest = await store.get(plan.id);
      if (!latest) return res.status(404).json({ error: "Plan not found" });
      const updated = {
        ...latest,
        checkpoint:
          run.trace.at(-1)?.tool === "model.failed"
            ? latest.checkpoint
            : undefined,
        runs: [
          run,
          ...(latest.runs ?? []).filter((old) => old.id !== run.id),
        ].slice(0, 8),
      };
      await store.put(updated);
      res.json({ plan: updated });
    } finally {
      running.delete(plan.id);
    }
  });

  app.patch("/api/plans/:id/steps/:index", async (req, res, next) => {
    if (running.has(req.params.id))
      return res.status(409).json({ error: "该计划正在运行" });
    try {
      const index = Number(req.params.index);
      const input = z
        .object({ status: z.enum(["todo", "done"]) })
        .parse(req.body);
      if (!Number.isInteger(index) || index < 0)
        return res.status(400).json({ error: "Invalid step index" });
      const plan = await store.get(req.params.id);
      if (!plan) return res.status(404).json({ error: "Plan not found" });
      if (!plan.steps[index])
        return res.status(404).json({ error: "Step not found" });
      plan.steps[index].status = input.status;
      await store.put(plan);
      res.json({ plan });
    } catch (error) {
      next(error);
    }
  });

  app.use(express.static(resolve(process.cwd(), "dist"), { index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(resolve(process.cwd(), "dist", "index.html"), (error) => {
      if (error) next();
    });
  });

  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const message =
        error instanceof Error ? error.message : "Unexpected server error";
      const status =
        typeof error === "object" && error !== null && "status" in error
          ? Number(error.status)
          : error instanceof z.ZodError
            ? 400
            : 500;
      if (error instanceof z.ZodError)
        return res
          .status(400)
          .json({ error: "Invalid request", issues: error.issues });
      res.status(status).json({ error: message });
    },
  );

  return app;
}

const port = Number(process.env.PORT ?? 8791);
if (process.env.NODE_ENV !== "test") {
  createServer().listen(port, "127.0.0.1", () =>
    console.log(`OpenContrib Scout API listening on http://127.0.0.1:${port}`),
  );
}
