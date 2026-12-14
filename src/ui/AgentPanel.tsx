import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  Bot,
  Clock3,
  ExternalLink,
  LoaderCircle,
} from "lucide-react";
import type { ContributionPlan } from "../../server/domain";
import type { Run } from "../../server/rag/agent";
import "./agent.css";

export function AgentPanel({
  plan,
  onUpdate,
}: {
  plan: ContributionPlan;
  onUpdate: (plan: ContributionPlan) => void;
}) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [localModel, setLocal] = useState(true);
  const [remote, setRemote] = useState("");
  const [external, setExternal] = useState(false);
  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d) => setRemote(d.remote ?? ""))
      .catch(() => {});
  }, []);
  const [selected, setSelected] = useState("");
  const runs = plan.runs ?? [];
  const current = runs.find((r) => r.id === selected) ?? runs[0];
  async function submit(resume = false) {
    if (busy || (!resume && question.trim().length < 2)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/plans/" + plan.id + "/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: resume ? plan.checkpoint?.question : question,
          localModel,
          external,
          resume,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onUpdate(data.plan);
      setSelected("");
      setQuestion("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "检索失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rag-panel">
      <header>
        <Bot size={19} />
        <a href={plan.issue.url} target="_blank" rel="noreferrer">
          {plan.issue.repo} #{plan.issue.number} <ExternalLink size={12} />
        </a>
      </header>
      <h2>{plan.issue.title}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          aria-label="仓库问题"
          placeholder="想了解哪段代码、测试或贡献要求？"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={320}
          disabled={busy}
        />
        <div>
          {remote ? (
            <select
              aria-label="模型"
              value={external ? "external" : localModel ? "local" : "none"}
              disabled={busy}
              onChange={(e) => {
                setLocal(e.target.value === "local");
                setExternal(e.target.value === "external");
              }}
            >
              <option value="local">本机 Ollama</option>
              <option value="none">仅关键词</option>
              <option value="external">
                发送问题与片段至已配置的 {remote}
              </option>
            </select>
          ) : (
            <label>
              <input
                type="checkbox"
                checked={localModel}
                disabled={busy}
                onChange={(e) => setLocal(e.target.checked)}
              />{" "}
              本机 Ollama · 向量检索与生成
            </label>
          )}
          <button
            className="button-search"
            disabled={busy || question.trim().length < 2}
          >
            {busy ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <ArrowUpRight size={14} />
            )}
            {busy ? "检索中" : "开始检索"}
          </button>
        </div>
      </form>
      <div className="rag-prompts">
        {[
          "有哪些相关 PR？",
          "提交前要运行哪些检查？",
          "Issue 的验收要求是什么？",
        ].map((q) => (
          <button key={q} disabled={busy} onClick={() => setQuestion(q)}>
            {q}
          </button>
        ))}
      </div>
      {plan.checkpoint && (
        <button
          disabled={busy}
          className="button-outline"
          onClick={() => void submit(true)}
        >
          从检查点恢复 · {plan.checkpoint.model} · {plan.checkpoint.question}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {busy ? (
        <p role="status">
          正在读取仓库文件并查找相关原文，首次加载模型可能需要一些时间。
        </p>
      ) : current ? (
        <Result key={current.id} run={current} planId={plan.id} />
      ) : (
        <p>
          提问后会显示匹配的原文、来源和工具调用记录。关闭模型后只做关键词检索。每个计划在本机保留最近
          8 次问答。
        </p>
      )}
      {runs.length > 1 && (
        <details className="rag-history">
          <summary>
            <Clock3 size={13} /> 历史记录 · {runs.length}
          </summary>
          {runs.map((r) => (
            <button
              disabled={busy}
              key={r.id}
              onClick={() => setSelected(r.id)}
            >
              {r.question} · {new Date(r.at).toLocaleString("zh-CN")}
            </button>
          ))}
        </details>
      )}
    </section>
  );
}

function Result({ run: r, planId }: { run: Run; planId: string }) {
  const [spec, setSpec] = useState("");
  async function preview() {
    setSpec("正在连接本机 Forge…");
    try {
      const response = await fetch("/api/plans/" + planId + "/forge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: r.id }),
      });
      const payload = await response.json();
      setSpec(response.ok ? JSON.stringify(payload, null, 2) : payload.error);
    } catch {
      setSpec("无法连接 Forge");
    }
  }
  const cited = r.source ? r.hits[r.source - 1] : null;
  return (
    <article aria-live="polite">
      <div className="rag-meta">
        <b>
          {
            {
              answered: "模型回答",
              extracts: "原文检索",
              insufficient: "证据不足",
            }[r.mode]
          }
        </b>{" "}
        {r.documents} 份资料 · {r.chunks} 个片段 ·{" "}
        {(r.durationMs / 1000).toFixed(2)} s
      </div>
      <h3>{r.question}</h3>
      {r.usage && (
        <small>
          生成用量 · 输入 {r.usage.input} / 输出 {r.usage.output}{" "}
          tokens（仅统计模型返回的用量）
        </small>
      )}
      <p>{r.answer}</p>
      {cited && (
        <blockquote>
          {r.quote}
          <br />
          <a href={cited.url} target="_blank" rel="noreferrer">
            [{r.source}] {cited.name} <ExternalLink size={12} />
          </a>
          <small>引文与原文匹配，结论仍需核实。</small>
        </blockquote>
      )}
      {r.warnings.map((w) => (
        <p className="rag-warning" key={w}>
          {w}
        </p>
      ))}
      {r.hits.map((hit, i) => (
        <details key={i} open={r.mode === "extracts" && i === 0}>
          <summary>
            [{i + 1}] {hit.name}{" "}
            {hit.symbols?.length ? (
              <small>定义 · {hit.symbols.map((s) => s.name).join(" · ")}</small>
            ) : null}
            <small>
              BM25 {hit.bm25.toFixed(2)}{" "}
              {hit.cosine !== undefined && " · cos " + hit.cosine.toFixed(2)}
            </small>
          </summary>
          {hit.symbols?.map((s) => (
            <small key={s.name + "-" + s.start}>
              <a
                href={hit.url.split("#")[0] + "#L" + s.start + "-L" + s.end}
                target="_blank"
                rel="noreferrer"
              >
                {s.name} · L{s.start}–{s.end} <ExternalLink size={11} />
              </a>
            </small>
          ))}
          <pre>{hit.text}</pre>
          <a href={hit.url} target="_blank" rel="noreferrer">
            打开 GitHub 原文 <ExternalLink size={12} />
          </a>
        </details>
      ))}
      <details open>
        <summary>调用轨迹 · {r.trace.length} 步</summary>
        {r.trace.map((t, i) => (
          <div className="rag-event" key={i}>
            <b>{t.tool}</b>
            <span>{t.ms} ms</span>
            <small>{t.detail}</small>
          </div>
        ))}
        <small>
          {new Date(r.at).toLocaleString("zh-CN")} · Issue 和 PR
          使用创建计划时的快照
        </small>
      </details>
      <button className="button-outline" onClick={() => void preview()}>
        发送到本机 Forge 预览任务 · Ollama
      </button>
      {spec && <pre>{spec}</pre>}
    </article>
  );
}
