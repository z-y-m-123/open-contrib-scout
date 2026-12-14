import { useState } from "react";
import replay from "../../docs/express-replay.json";

interface Search {
  commit: string;
  files: number;
  reused: number;
  skipped: number;
  error?: string;
  results: { name: string; score: number }[];
  references: { file: string; line: number; kind: string; name: string }[];
}
export function Replay() {
  const [repo, setRepo] = useState("expressjs/express");
  const [q, setQ] = useState("render");
  const [data, setData] = useState<Search>();
  const [error, setError] = useState("");
  const [target, setTarget] = useState("");
  async function search() {
    setData(undefined);
    setError("");
    try {
      const response = await fetch("/api/index/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo, query: q }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      setTarget("https://github.com/" + repo + "/blob/" + result.commit + "/");
      setData(result);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <section className="lab">
      <details>
        <summary>
          Express · 历史 PR 回放{" "}
          <span>
            Recall@5 {(replay.recallAt5 * 100).toFixed(0)}%　MRR@5{" "}
            {replay.mrrAt5.toFixed(3)}
          </span>
        </summary>
        <p>
          用 8 条合并标题检索各自父提交，再与实际改动的 JS
          文件比对。展开可检查漏检结果。
        </p>
        {replay.rows.map((row) => (
          <details key={row.commit}>
            <summary>
              <b>{row.rank ? "第 " + row.rank + " 位" : "未命中"}</b>{" "}
              {row.title}
            </summary>
            <p>前五名　{row.predicted.join(" · ")}</p>
            <p>实际改动　{row.expected.join(" · ")}</p>
            <a
              href={"https://github.com/expressjs/express/commit/" + row.commit}
              target="_blank"
              rel="noreferrer"
            >
              查看提交差异 ↗
            </a>
          </details>
        ))}
      </details>
      <details>
        <summary>代码索引 · 文件与调用关系</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <input
            aria-label="已索引仓库"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
          />
          <input
            aria-label="符号或任务"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="button-search">查找定义与调用</button>
        </form>
        {error && <p>{error}</p>}
        {data && (
          <>
            <p>
              {data.commit.slice(0, 8)} · {data.files} 个文件 · 复用{" "}
              {data.reused} · 跳过 {data.skipped} · 按名称匹配，调用关系需核实
            </p>
            {data.results.map((r) => (
              <a
                key={r.name}
                href={target + r.name}
                target="_blank"
                rel="noreferrer"
              >
                {r.name} · {r.score.toFixed(2)} ↗{" "}
              </a>
            ))}
            {data.references.map((r, i) => (
              <p key={i}>
                {r.kind === "caller" ? r.name + " → 调用" : "定义 " + r.name}　
                <a
                  href={target + r.file + "#L" + r.line}
                  target="_blank"
                  rel="noreferrer"
                >
                  {r.file} L{r.line}
                </a>
              </p>
            ))}
          </>
        )}
      </details>
    </section>
  );
}
