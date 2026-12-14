import { definitions, type SymbolSpan } from "./symbols.js";

export interface Document {
  excerpt?: boolean;
  kind: "issue" | "pr" | "guide" | "code";
  name: string;
  url: string;
  text: string;
}

export interface Passage extends Document {
  symbols?: SymbolSpan[];
  start: number;
  end: number;
}

export interface Hit extends Passage {
  bm25: number;
  cosine?: number;
}

// Line boundaries let the UI link straight to GitHub, including after overlap.
export function chunk(doc: Document): Passage[] {
  const lines = doc.text.replace(/\r\n?/g, "\n").split("\n");
  const passages: Passage[] = [];
  const declarations =
    doc.kind === "code" ? definitions(doc.name, doc.text) : [];
  let i = 0;
  while (i < lines.length && passages.length < 24) {
    const start = i;
    let size = 0;
    do {
      size += lines[i++].length + 1;
    } while (
      i < lines.length &&
      i - start < 18 &&
      size + lines[i].length < 720
    );
    const text = lines.slice(start, i).join("\n").slice(0, 720);
    if (text.trim()) {
      const symbols = declarations.filter(
        (span) =>
          span.start > start &&
          span.start <= i &&
          text.includes(span.name.split(".").at(-1)!),
      );
      const anchor =
        ["code", "guide"].includes(doc.kind) && !doc.excerpt
          ? "#L" + (start + 1) + "-L" + i
          : "";
      passages.push({
        ...doc,
        ...(symbols.length ? { symbols } : {}),
        text,
        url: doc.url + anchor,
        start: start + 1,
        end: i,
      });
    }
    if (i < lines.length && i - start > 4) i -= 2;
  }
  return passages;
}

const stop = new Set(
  "what which how should would when this does can where the are with for and from have about before there any that our using".split(
    " ",
  ),
);
function tokens(text: string) {
  const words =
    text.toLowerCase().match(/[a-z0-9]{2,}|[\p{Script=Han}]+/gu) ?? [];
  return words.flatMap((w) => {
    if (stop.has(w)) return [];
    if (/^\p{Script=Han}/u.test(w))
      return Array.from(w.slice(1), (_, i) => w.slice(i, i + 2));
    return [
      w.replace(
        /^(test|check|change|requirement|guideline|request|label|file|button|step)s$/,
        "$1",
      ),
    ];
  });
}

const glossary: [RegExp, string][] = [
  [/测试|验证/, "test tests"],
  [/运行|执行/, "run"],
  [/提交|贡献|规范/, "contributing pull request"],
  [/验收|预期|需求/, "issue done expected acceptance"],
  [/默认/, "default defaults config"],
  [/检查|校验/, "checks ci"],
  [/审查|评审|审核/, "review"],
  [/重复|相关|已有|撞车|合并请求/, "PR pull request"],
  [/键盘|方向键/, "keyboard arrow"],
  [/导航/, "navigation"],
  [/标签|文案/, "label"],
  [/按钮/, "button"],
  [/展开|折叠/, "expand collapse"],
  [/安装/, "install"],
];

export function expand(query: string) {
  return [
    query,
    ...glossary
      .filter(([pattern]) => pattern.test(query))
      .map(([, terms]) => terms),
  ].join(" ");
}

export function route(question: string): Document["kind"] | undefined {
  if (
    /重复|相关.*PR|已有.*PR|撞车|overlap|duplicate|open pull request/i.test(
      question,
    )
  )
    return "pr";
  if (
    /贡献|提交前|指南|规范|评审|检查|如何运行|contribut|review|run tests/i.test(
      question,
    )
  )
    return "guide";
  if (/验收|预期|需求|acceptance|expected behavior/i.test(question))
    return "issue";
  if (
    /源码|文件|实现|代码|定义|函数|默认|default|source|implementation|\.\w{1,4}\b/i.test(
      question,
    )
  )
    return "code";
}

export type Embed = ((texts: string[]) => Promise<number[][]>) & {
  similarity?: (texts: string[]) => Promise<number[]>;
};

export async function retrieve(
  passages: Passage[],
  question: string,
  embed?: Embed,
  intent = route(question),
) {
  const query = expand(question);
  const identifiers = new Set(question.match(/[a-zA-Z_$][\w$]*/g));
  const terms = [...new Set(tokens(query))];
  const corpus = passages.map((p) => tokens(p.name + " " + p.text));
  const avg =
    corpus.reduce((n, words) => n + words.length, 0) / corpus.length || 1;
  const idfs = terms.map((t) => {
    const frequency = corpus.filter((words) => words.includes(t)).length;
    return Math.log(1 + (corpus.length - frequency + 0.5) / (frequency + 0.5));
  });
  const hits: Hit[] = passages.map((p, i) => {
    const words = corpus[i];
    const bm25 = terms.reduce((sum, t, j) => {
      const tf = words.filter((w) => w === t).length;
      return (
        sum +
        (idfs[j] * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * words.length) / avg))
      );
    }, 0);
    return { ...p, bm25 };
  });
  if (embed && passages.length) {
    const inputs = [query, ...passages.map((p) => p.name + "\n" + p.text)];
    if (embed.similarity) {
      const scores = await embed.similarity(inputs);
      if (
        scores.length !== hits.length ||
        scores.some((x) => !Number.isFinite(x))
      )
        throw Error("Missing scores");
      scores.forEach((score, i) => (hits[i].cosine = score));
    } else {
      const [q, ...vectors] = await embed(inputs);
      if (!q?.length || vectors.length !== hits.length)
        throw new Error("Missing vectors");
      const norm = (a: number[]) => Math.hypot(...a);
      vectors.forEach((v, i) => {
        const scale = norm(q) * norm(v);
        if (v.length !== q.length || !scale || !Number.isFinite(scale))
          throw new Error("Invalid vectors");
        hits[i].cosine = v.reduce((sum, x, j) => sum + x * q[j], 0) / scale;
      });
    }
  }
  const lexical = hits
    .filter((h) => h.bm25 > 0)
    .sort((a, b) => b.bm25 - a.bm25);
  const dense = hits
    .filter((h) => (h.cosine ?? 0) >= 0.3)
    .sort((a, b) => b.cosine! - a.cosine!);
  const rrf = (list: Hit[], hit: Hit) =>
    list.includes(hit) ? 1 / (10 + list.indexOf(hit)) : 0;
  const score = (h: Hit) => {
    const command =
      /\b(?:npm|bun|cargo|pnpm|yarn|pytest|go)\s+(?:run|test|check|lint|build)/i.test(
        h.text,
      );
    const boost = command && /\brun\b|运行|检查/i.test(query) ? 2 : 1;
    const definition =
      intent === "code" &&
      h.symbols?.some(({ name }) => identifiers.has(name.split(".").at(-1)!));
    return (
      (rrf(lexical, h) + rrf(dense, h)) *
      (intent === h.kind ? 1.5 : 1) *
      boost *
      (definition ? 3 : 1)
    );
  };
  const ranked = hits
    .filter((h) => h.bm25 > 0 || (h.cosine ?? 0) >= 0.52)
    .sort((a, b) => score(b) - score(a));
  return ranked
    .filter(
      (h, i) =>
        !ranked
          .slice(0, i)
          .some(
            (other) =>
              h.name === other.name && other.text.trim() === h.text.trim(),
          ),
    )
    .slice(0, 3);
}
