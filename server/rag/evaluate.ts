import { chunk, retrieve, type Document, type Embed } from "./retrieve.js";
import { ollama } from "./ollama.js";

// Synthetic, single-relevant-document queries. Use the same corpus in both arms.
const fixtures: [Document["kind"], string, string][] = [
  [
    "issue",
    "Issue #12",
    "Expected behavior: arrow keys move focus and Enter chooses the highlighted result. Done when keyboard navigation works.",
  ],
  [
    "code",
    "src/focus.ts",
    "export function moveFocus(index: number, delta: number) { return Math.max(index + delta, 0) }",
  ],
  [
    "code",
    "src/config.ts",
    "export const defaults = { expandLabel: 'Expand navigation', collapseLabel: 'Collapse navigation' }",
  ],
  [
    "code",
    "test/focus.test.ts",
    "it('keeps focus above zero', () => expect(moveFocus(0, -1)).toBe(0))",
  ],
  [
    "guide",
    "CONTRIBUTING.md",
    "Run npm test and npm run lint before opening a pull request. Each change needs a maintainer review.",
  ],
  [
    "guide",
    "docs/setup.md",
    "Install dependencies with pnpm install. Requires Node.js 22 or later.",
  ],
  ["pr", "PR #53", "Fix missing arrow key handling in command palette"],
  ["pr", "PR #77", "Document installation on Windows"],
  [
    "code",
    "src/storage.ts",
    "export const database = 'sqlite'; export const file = 'plans.db'",
  ],
  [
    "guide",
    "docs/accessibility.md",
    "Screen reader announcements use the live region. Preserve visible focus rings.",
  ],
];
const cases: [string, string | null][] = [
  ["验收要求是什么？", "Issue #12"],
  ["moveFocus implementation", "src/focus.ts"],
  ["expandLabel 默认值是什么？", "src/config.ts"],
  ["test focus above zero", "test/focus.test.ts"],
  ["提交前需要哪些检查？", "CONTRIBUTING.md"],
  ["如何安装依赖？", "docs/setup.md"],
  ["PR for arrow key handling", "PR #53"],
  ["Windows documentation", "PR #77"],
  ["where are plans persisted", "src/storage.ts"],
  ["assistive technology for visually impaired users", "docs/accessibility.md"],
  ["approval by a maintainer", "CONTRIBUTING.md"],
  ["minimum Node version", "docs/setup.md"],
  ["annual marketing budget", null],
  ["办公地点在哪里？", null],
  ["Kubernetes deployment", null],
  ["release schedule", null],
];
const passages = fixtures.flatMap(([kind, name, text]) =>
  chunk({ kind, name, text, url: "https://example.org/" }),
);
async function evaluate(name: string, embed?: Embed) {
  let hits = 0,
    rr = 0,
    rejected = 0;
  const count = cases.filter(([, target]) => target).length;
  for (const [query, target] of cases) {
    const result = await retrieve(passages, query, embed);
    const rank = result.findIndex((h) => h.name === target) + 1;
    if (target && rank) {
      hits++;
      rr += 1 / rank;
    }
    if (!target && !result.length) rejected++;
    if (target ? !rank : result.length)
      console.log(
        "Miss",
        query,
        "expected",
        target,
        "got",
        result.map((r) => r.name),
      );
  }
  console.log(name, {
    questions: count,
    "Recall@3": hits / count,
    "MRR@3": Number((rr / count).toFixed(3)),
    emptyOnUnanswerable: rejected + "/" + (cases.length - count),
  });
}
await evaluate("BM25 + rules");
if (process.argv.includes("--hybrid")) {
  const models = ollama();
  await evaluate("BM25 + rules + " + models.embedding + " + RRF", models.embed);
}
