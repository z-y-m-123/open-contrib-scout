import { describe, it, expect, vi } from "vitest";
import { ask } from "./agent.js";
import { createPlan } from "../plan.js";
import { chunk, retrieve } from "./retrieve.js";
import { type Models } from "./ollama.js";

const plan = createPlan(
  {
    id: 1,
    repo: "example/tool",
    number: 42,
    title: "Keyboard navigation",
    body: "Use arrow keys to navigate. See src/nav.ts",
    repoUrl: "https://github.com/example/tool",
    url: "https://github.com/example/tool/issues/42",
    author: "abc",
    createdAt: "",
    updatedAt: "",
    comments: 1,
    labels: [],
    language: null,
    score: 70,
    reasons: [],
  },
  { skill: "TS" },
);
const fetcher = async (input: RequestInfo | URL) =>
  Response.json({
    encoding: "base64",
    content: Buffer.from(
      String(input).includes("README")
        ? "Run npm test before submitting."
        : "export const arrowStep = 1;",
    ).toString("base64"),
  });
const answer = {
  action: "answer",
  source: 1,
  answer: "使用方向键。",
  quote: "Use arrow keys",
};
const models: Models = {
  model: "test",
  embedding: "test",
  embed: async (inputs) => inputs.map(() => [1, 0]),
  generate: async () => answer,
};

describe("retrieval and generation", () => {
  it("resumes generation without repeating GitHub or vector calls", async () => {
    let checkpoint: import("./agent.js").Checkpoint | undefined;
    const failed = await ask(plan, "keyboard", {
      fetcher,
      models: {
        ...models,
        generate: async () => {
          throw Error("offline");
        },
      },
      save: async (state) => {
        checkpoint = state;
      },
    });
    expect(failed.state).toBe("degraded");
    expect(checkpoint?.stage).toBe("generate");
    const fetchAgain = vi.fn(),
      embedAgain = vi.fn();
    const resumed = await ask(plan, "keyboard", {
      fetcher: fetchAgain,
      models: { ...models, embed: embedAgain },
      resume: checkpoint,
    });
    expect(resumed.id).toBe(failed.id);
    expect(resumed.mode).toBe("answered");
    expect(fetchAgain).not.toHaveBeenCalled();
    expect(embedAgain).not.toHaveBeenCalled();
  });
  it("ranks a declaration above repeated call sites and preserves its location", async () => {
    const doc = {
      kind: "code" as const,
      name: "src/api.ts",
      text: "lookupUser(); lookupUser(); lookupUser();",
      url: "https://example.com/file",
    };
    const found = await retrieve(
      [
        ...chunk(doc),
        ...chunk({
          ...doc,
          name: "src/user.ts",
          text: "export function lookupUser(id: number) { return users[id] }",
        }),
      ],
      "lookupUser 函数在哪里定义？",
    );
    expect(found[0].name).toBe("src/user.ts");
    expect(found[0].symbols).toEqual([
      { name: "lookupUser", start: 1, end: 1 },
    ]);
    expect(found[0].url).toContain("#L1-L1");
  });
  it("indexes JS methods and TSX declarations without executing code", () => {
    const doc = {
      kind: "code" as const,
      name: "src/store.js",
      url: "",
      text: "throw Error(); class Store { save() {} }",
    };
    expect(chunk(doc)[0].symbols?.map((s) => s.name)).toEqual([
      "Store",
      "Store.save",
    ]);
    expect(
      chunk({
        ...doc,
        name: "Button.tsx",
        text: "export const Button = () => <button />",
      })[0].symbols?.[0].name,
    ).toBe("Button");
    expect(chunk({ ...doc, kind: "guide" })[0].symbols).toBeUndefined();
  });
  it("links overlapping chunks to exact lines", () => {
    const blocks = chunk({
      name: "src/nav.ts",
      kind: "code",
      url: "https://example.com/file",
      text: Array.from({ length: 25 }, (_, i) => "line " + (i + 1)).join("\n"),
    });
    expect(blocks.map((b) => b.url.split("#")[1])).toEqual([
      "L1-L18",
      "L17-L25",
    ]);
    expect(blocks[1].text.startsWith("line 17\n")).toBe(true);
  });
  it("uses vector similarity to recover a synonym with no lexical hit", async () => {
    const passages = chunk({
      name: "main",
      kind: "code",
      url: "",
      text: "save to disk",
    });
    expect(await retrieve(passages, "persist")).toHaveLength(0);
    expect(
      (await retrieve(passages, "persist", models.embed))[0].cosine,
    ).toBeCloseTo(1);
  });
  it("honors one search request and validates the second tool result", async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce({ action: "search", query: "arrow" })
      .mockResolvedValueOnce(answer);
    const result = await ask(plan, "keyboard navigation", {
      fetcher,
      models: { ...models, generate },
    });
    expect(result.mode).toBe("answered");
    expect(result.trace.map((t) => t.tool)).toEqual([
      "github.read",
      "index.search",
      "ollama.chat",
      "index.search",
      "ollama.chat",
      "citation.verify",
    ]);
  });
  it("caps repeated search decisions", async () => {
    const generate = vi
      .fn()
      .mockResolvedValue({ action: "search", query: "arrow" });
    expect(
      (
        await ask(plan, "keyboard", {
          fetcher,
          models: { ...models, generate },
        })
      ).mode,
    ).toBe("insufficient");
    expect(generate).toHaveBeenCalledTimes(2);
  });
  it.each([
    { ...answer, quote: "imaginary text" },
    { ...answer, source: 4 },
    { ...answer, answer: "Use 'Delete key'." },
    { action: "other" },
  ])("suppresses unsupported output %j", async (output) => {
    const result = await ask(plan, "keyboard", {
      fetcher,
      models: { ...models, generate: async () => output },
    });
    expect(result.mode).toBe("extracts");
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.source).toBeUndefined();
  });
  it("falls back when GitHub and both models are unavailable", async () => {
    const unavailable = async () => {
      throw new Error("offline");
    };
    const result = await ask(plan, "keyboard", {
      fetcher: unavailable,
      models: { ...models, embed: unavailable, generate: unavailable },
    });
    expect(result.mode).toBe("extracts");
    expect(result.warnings).toHaveLength(3);
    expect(result.hits[0].name).toBe("Issue #42");
  });
  it("does not infer that an unobserved PR is absent", async () => {
    const generate = vi.fn();
    expect(
      (
        await ask(plan, "有哪些相关 PR？", {
          fetcher,
          models: { ...models, generate },
        })
      ).mode,
    ).toBe("insufficient");
    expect(generate).not.toHaveBeenCalled();
  });
});
