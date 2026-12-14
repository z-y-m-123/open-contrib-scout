import { randomUUID } from "node:crypto";
import type { ContributionPlan } from "../domain.js";
import { chunk, retrieve, route, type Hit } from "./retrieve.js";
import { sources } from "./sources.js";
import { decision, type Models } from "./ollama.js";
import { loadIndex, indexedPassages } from "./repository.js";

export interface Checkpoint {
  scope: import("./retrieve.js").Passage[];
  warnings: string[];
  stage: "generate";
  id: string;
  question: string;
  round: number;
  query: string;
  model: string;
  hits: Hit[];
  trace: Run["trace"];
  usage: { input: number; output: number };
  documents: number;
  chunks: number;
}

export interface Run {
  usage?: { input: number; output: number };
  state?: "complete" | "degraded" | "abstained";
  id: string;
  question: string;
  at: string;
  durationMs: number;
  mode: "answered" | "extracts" | "insufficient";
  answer: string;
  quote?: string;
  source?: number;
  hits: Hit[];
  trace: { tool: string; detail: string; ms: number }[];
  documents: number;
  chunks: number;
  warnings: string[];
}

export async function ask(
  plan: ContributionPlan,
  question: string,
  options: {
    fetcher: typeof fetch;
    token?: string;
    models?: Models;
    resume?: Checkpoint;
    save?: (state: Checkpoint) => Promise<void>;
  },
): Promise<Run> {
  const start = Date.now();
  const resume = options.resume;
  const id = resume?.id ?? randomUUID();
  const usage = { ...(resume?.usage ?? { input: 0, output: 0 }) };
  const trace: Run["trace"] = [...(resume?.trace ?? [])];
  const warnings: string[] = [...(resume?.warnings ?? [])];
  let checkpoint = start;
  function record(tool: string, detail: string) {
    const now = Date.now();
    trace.push({ tool, detail, ms: now - checkpoint });
    checkpoint = now;
  }
  const intent = route(question);
  const { docs, failed } = resume
    ? { docs: [], failed: 0 }
    : await sources(plan, options.fetcher, options.token, intent === "pr");
  if (failed)
    warnings.push(failed + " 个文件未能读取，仅使用其余资料和已保存的快照。");
  const snapshot =
    intent === "pr" ? undefined : await loadIndex(plan.issue.repo);
  const passages = docs.flatMap(chunk);
  if (resume) record("checkpoint.resume", "恢复模型调用，复用已保存的检索结果");
  else
    record(
      intent === "pr" ? "snapshot.pr" : "github.read",
      docs.map((d) => d.name).join(" · ") || "当前计划没有已记录的相关 PR",
    );
  const base =
    resume?.scope ??
    (intent === "pr"
      ? passages
      : passages.filter(
          (p) => p.kind !== "pr" || /\bPR\b|pull request/i.test(question),
        ));
  const models = options.models;
  let documents = resume?.documents ?? docs.length,
    chunks = resume?.chunks ?? passages.length;
  let hits: Hit[] = [];
  const finish = (
    mode: Run["mode"],
    answer: string,
    source?: number,
    quote?: string,
  ): Run => ({
    id,
    usage,
    state:
      mode === "insufficient"
        ? "abstained"
        : warnings.length
          ? "degraded"
          : "complete",
    question,
    at: new Date(start).toISOString(),
    durationMs: Date.now() - start,
    mode,
    answer,
    source,
    quote,
    hits,
    trace,
    documents,
    chunks,
    warnings,
  });
  const insufficient = () =>
    finish(
      "insufficient",
      "当前资料不足以回答。可补充文件名或函数名，或打开原始 Issue 核实。",
    );
  let query = resume?.query ?? question;
  let embed = models?.embed;
  // Allow one model-directed follow-up search. Neither tool can modify the repository.
  for (let round = resume?.round ?? 0; round < 2; round++) {
    if (resume && round === resume.round) hits = resume.hits;
    else {
      const indexed = snapshot ? indexedPassages(snapshot, query) : [];
      const names = new Set(indexed.map((p) => p.name));
      const scope = [...base.filter((p) => !names.has(p.name)), ...indexed];
      documents = new Set(scope.map((p) => p.name)).size;
      chunks = scope.length;
      if (snapshot)
        record(
          "index.code",
          snapshot.commit.slice(0, 8) +
            " · " +
            snapshot.files.length +
            " 个文件 · " +
            [...names].join(" · "),
        );
      try {
        hits = await retrieve(scope, query, embed, intent);
      } catch {
        warnings.push("向量模型不可用，已改用 BM25 关键词检索。");
        embed = undefined;
        hits = await retrieve(scope, query, undefined, intent);
      }
      record(
        "index.search",
        (embed ? "BM25 + " + models?.embedding + " · RRF" : "BM25") +
          " · " +
          query +
          " → " +
          hits.length +
          " 条",
      );
    }
    if (!hits.length) return insufficient();
    if (!models) break;
    await options.save?.(
      structuredClone({
        stage: "generate" as const,
        id,
        question,
        round,
        query,
        model: models.model,
        hits,
        trace,
        usage,
        documents,
        chunks,
        scope: base,
        warnings,
      }),
    );
    let output;
    try {
      output = decision.safeParse(
        await models.generate(question, hits, round === 1, (input, output) => {
          usage.input += input;
          usage.output += output;
        }),
      );
    } catch {
      warnings.push("生成模型不可用或输出异常，可以从检查点恢复。");
      record("model.failed", models.model + " · 调用失败");
      break;
    }
    record(
      models.transport === "compatible" ? "compatible.chat" : "ollama.chat",
      models.model + " · " + (output.success ? output.data.action : "格式无效"),
    );
    if (!output.success) {
      warnings.push("模型输出未通过结构校验，已隐藏回答。");
      break;
    }
    const action = output.data;
    if (action.action === "abstain") return insufficient();
    if (action.action === "search") {
      if (round || query === action.query) return insufficient();
      query = question + " " + action.query;
      continue;
    }
    const cited = hits[action.source - 1];
    const values = Array.from(
      action.answer.matchAll(/[`"'“]([^“”`"'\n]{2,100})[`"'”]|#(\d+)\b/g),
      (m) => m[1] ?? "#" + m[2],
    );
    // A model may end a code excerpt with sentence punctuation. Only display the exact span.
    const quote = cited?.text.includes(action.quote)
      ? action.quote
      : action.quote.replace(/[.。]$/, "");
    if (
      quote.length < 6 ||
      !cited?.text.includes(quote) ||
      values.some((value) => !(cited.name + "\n" + cited.text).includes(value))
    ) {
      warnings.push("引用原文或回答中的引号内容、编号与片段不符，已隐藏回答。");
      record("citation.verify", "引用未通过");
      break;
    }
    record("citation.verify", "原文匹配 · " + cited.name);
    return finish("answered", action.answer, action.source, quote);
  }
  return finish("extracts", "已找到相关片段，请对照原文核实。");
}
