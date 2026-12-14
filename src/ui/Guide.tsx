import { useState } from "react";
import { ArrowUpRight, BookOpen, Languages } from "lucide-react";
import { MindMap, palette } from "./MindMap";
import { topics } from "./maps";
import "./guide.css";

const repo = "https://github.com/z-y-m-123/open-contrib-scout/blob/main/";

export function Guide({ openAgent }: { openAgent: () => void }) {
  const [lang, setLang] = useState<"zh" | "en">("zh");
  const [page, setPage] = useState(0);
  const [index, setIndex] = useState(0);
  const zh = lang === "zh";
  const topic = topics[page];
  const branch = topic.branches[index];
  return (
    <section className="guide" lang={lang}>
      <div className="guide-row">
        <span className="section-kicker">SCOUT / FIELD GUIDE</span>
        <button
          className="button-outline"
          onClick={() => setLang(zh ? "en" : "zh")}
        >
          <Languages size={15} />
          {zh ? "English" : "简体中文"}
        </button>
      </div>
      <h1>{zh ? "项目图解" : "Visual guide"}</h1>
      <nav aria-label={zh ? "图解主题" : "Topics"}>
        {topics.map((t, i) => (
          <button
            key={t.id}
            aria-pressed={i === page}
            onClick={() => {
              setPage(i);
              setIndex(0);
            }}
          >
            <span>0{i + 1}</span> {t[lang][0]}
          </button>
        ))}
      </nav>
      <article>
        <h2>{topic[lang][2]}</h2>
        <p>
          {zh
            ? "点选分支，查看示例和对应源码。"
            : "Select a branch for an example and its source code."}
        </p>
        <MindMap topic={topic} lang={lang} active={index} choose={setIndex} />
        <div className="guide-compact">
          {topic.branches.map((b, i) => (
            <button
              key={i}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              style={{ borderLeftColor: palette[i] }}
            >
              <b style={{ color: palette[i] }}>{b[lang][0]}</b>
              {b[lang].slice(1, 3).join(" · ")}
            </button>
          ))}
        </div>
        <div
          className="guide-detail"
          aria-live="polite"
          style={{ borderLeftColor: palette[index] }}
        >
          <strong style={{ color: palette[index] }}>{branch[lang][0]}</strong>
          <p>{branch[lang][3]}</p>
          <a href={repo + branch.file} target="_blank" rel="noreferrer">
            {branch.file} <ArrowUpRight size={14} />
          </a>
        </div>
      </article>
      <div className="guide-row">
        <a
          href={repo + (zh ? "docs/workflows.zh-CN.md" : "docs/workflows.md")}
          target="_blank"
          rel="noreferrer"
        >
          <BookOpen size={16} />
          {zh ? "阅读中文使用指南" : "Read the developer guide"}
        </a>
        <button className="button-search" onClick={openAgent}>
          {zh ? "进入仓库问答" : "Open repository Q&A"}{" "}
          <ArrowUpRight size={16} />
        </button>
      </div>
    </section>
  );
}
