import { execFileSync } from "node:child_process";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import { chunk, type Document, type Passage } from "./retrieve.js";
import { definitions } from "./symbols.js";

export interface IndexedFile {
  name: string;
  sha: string;
  text: string;
  definitions: ReturnType<typeof definitions>;
  calls: { from: string; to: string; line: number }[];
}
export interface Snapshot {
  repo: string;
  commit: string;
  files: IndexedFile[];
  skipped: number;
  reused: number;
}
export function git(dir: string, ...args: string[]) {
  return execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
}
export function analyze(name: string, sha: string, text: string): IndexedFile {
  const def = definitions(name, text);
  const calls: IndexedFile["calls"] = [];
  try {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest);
    function visit(node: ts.Node, caller: string) {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        (ts.isFunctionExpression(node.right) || ts.isArrowFunction(node.right))
      ) {
        caller = node.left.getText(file);
        def.push({
          name: caller,
          start:
            file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          end: file.getLineAndCharacterOfPosition(node.getEnd()).line + 1,
        });
      }
      if (
        ts.isFunctionDeclaration(node) ||
        ts.isMethodDeclaration(node) ||
        (ts.isVariableDeclaration(node) &&
          node.initializer &&
          (ts.isArrowFunction(node.initializer) ||
            ts.isFunctionExpression(node.initializer)))
      )
        caller = node.name?.getText(file) ?? caller;
      if (ts.isCallExpression(node)) {
        const target = node.expression;
        const to = ts.isIdentifier(target)
          ? target.text
          : ts.isPropertyAccessExpression(target)
            ? target.name.text
            : "";
        if (to)
          calls.push({
            from: caller,
            to,
            line:
              file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          });
      }
      ts.forEachChild(node, (child) => visit(child, caller));
    }
    visit(file, "<module>");
  } catch {
    calls.length = 0;
  }
  return { name, sha, text, definitions: def, calls };
}
export function indexGit(
  dir: string,
  repo: string,
  ref = "HEAD",
  previous?: Snapshot,
): Snapshot {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo) ||
    repo.split("/").some((x) => x === "." || x === "..")
  )
    throw Error("Expected owner/repo");
  const commit = git(
    dir,
    "rev-parse",
    "--verify",
    "--end-of-options",
    ref + "^{commit}",
  ).trim();
  const entries = git(dir, "ls-tree", "-rlz", commit).split("\0");
  const cache = new Map(previous?.files.map((f) => [f.name, f]));
  const files: IndexedFile[] = [];
  let skipped = 0,
    reused = 0,
    bytes = 0;
  for (const entry of entries) {
    const match = /^100\d{3} blob ([a-f0-9]+)\s+(\d+)\t(.+)$/s.exec(entry);
    if (!match) continue;
    const [, sha, size, name] = match;
    if (
      !/\.[cm]?[jt]sx?$/i.test(name) ||
      /(^|\/)(node_modules|dist|vendor|coverage|build)\//.test(name) ||
      /\.min\.js$/.test(name)
    )
      continue;
    if (
      +size > 200000 ||
      files.length >= 1500 ||
      bytes + Number(size) > 12000000
    ) {
      skipped++;
      continue;
    }
    bytes += Number(size);
    const old = cache.get(name);
    if (old?.sha === sha) {
      files.push(old);
      reused++;
      continue;
    }
    const text = git(dir, "cat-file", "blob", sha);
    if (!text.includes("\0")) files.push(analyze(name, sha, text));
  }
  return { repo, commit, files, skipped, reused };
}
function location(repo: string) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error("Invalid repository");
  return ".data/index/v2-" + encodeURIComponent(repo) + ".json";
}
export async function loadIndex(repo: string): Promise<Snapshot | undefined> {
  try {
    return JSON.parse(await readFile(location(repo), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}
export async function publishIndex(s: Snapshot) {
  await mkdir(".data/index", { recursive: true });
  const path = location(s.repo),
    temp = path + "." + randomUUID();
  await writeFile(temp, JSON.stringify(s));
  await rename(temp, path);
}
export function references(s: Snapshot, symbol: string) {
  return s.files.flatMap((f) => [
    ...f.definitions
      .filter((d) => d.name.split(".").at(-1) === symbol)
      .map((d) => ({
        kind: "definition",
        file: f.name,
        line: d.start,
        name: d.name,
      })),
    ...f.calls
      .filter((c) => c.to === symbol)
      .map((c) => ({
        kind: "caller",
        file: f.name,
        line: c.line,
        name: c.from,
      })),
  ]);
}
export function rankFiles(s: Snapshot, q: string) {
  const words = [...new Set(q.match(/[a-zA-Z_$][\w$]{2,}/g) ?? [])]
    .filter(
      (w) =>
        !/^(the|for|and|from|with|this|that|not|where|what|how|fix|test|are|into|when|should|use|defined|source|function)$/i.test(
          w,
        ),
    )
    .slice(0, 40);
  const map = s.files.map((f) => {
    const terms = new Set(f.text.toLowerCase().match(/[a-z0-9_$]+/g) ?? []);
    const defs = new Set(f.definitions.map((d) => d.name.split(".").at(-1)));
    const calls = new Set(f.calls.map((c) => c.to));
    return { f, terms, defs, calls };
  });
  const weights = words.map((w) =>
    Math.log(
      1 +
        s.files.length /
          (1 + map.filter((m) => m.terms.has(w.toLowerCase())).length),
    ),
  );
  const callers = /调用|引用|caller|calls\b/i.test(q);
  return map
    .map(({ f, terms, defs, calls }) => {
      const score = words.reduce((sum, w, i) => {
        const t = w.toLowerCase();
        return (
          sum +
          weights[i] *
            ((terms.has(t) ? 1 : 0) +
              (f.name.toLowerCase().includes(t) ? 2 : 0) +
              (defs.has(w) ? (callers ? 1 : 6) : 0) +
              (calls.has(w) ? (callers ? 7 : 1) : 0))
        );
      }, 0);
      return { file: f, score };
    })
    .filter((x) => x.score > 0)
    .sort(
      (a, b) => b.score - a.score || a.file.name.localeCompare(b.file.name),
    );
}
export function indexedPassages(s: Snapshot, q: string): Passage[] {
  return rankFiles(s, q)
    .slice(0, 4)
    .flatMap(({ file: f }) => {
      const doc: Document = {
        name: f.name,
        url:
          "https://github.com/" +
          s.repo +
          "/blob/" +
          s.commit +
          "/" +
          f.name.split("/").map(encodeURIComponent).join("/"),
        kind: "code",
        text: f.text,
      };
      const focus = references(
        { ...s, files: [f] },
        q
          .match(/[a-zA-Z_$][\w$]*/g)
          ?.find(
            (w) =>
              f.definitions.some((d) => d.name === w) ||
              f.calls.some((c) => c.to === w),
          ) ?? "",
      )[0];
      const offset = Math.max(0, (focus?.line ?? 1) - 5);
      if (!offset) return chunk(doc);
      return chunk({
        ...doc,
        text: f.text.split("\n").slice(offset).join("\n"),
      }).map((p) => ({
        ...p,
        start: p.start + offset,
        end: p.end + offset,
        url: doc.url + "#L" + (p.start + offset) + "-L" + (p.end + offset),
        symbols: p.symbols?.map((x) => ({
          ...x,
          start: x.start + offset,
          end: x.end + offset,
        })),
      }));
    });
}
