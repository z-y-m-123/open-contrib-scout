import { describe, it, expect, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  analyze,
  rankFiles,
  references,
  indexGit,
  git,
  type Snapshot,
} from "./repository.js";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { compatible, ollama } from "./ollama.js";
import { Database } from "./storage.js";
import { randomUUID } from "node:crypto";

describe("repository workflow", () => {
  it("links direct call names and prioritizes declarations or callers by intent", () => {
    const s: Snapshot = {
      repo: "a/b",
      commit: "abc",
      reused: 0,
      skipped: 0,
      files: [
        analyze("x.ts", "a", "export function persist() {}"),
        analyze("y.ts", "b", "function save(){ persist() }"),
      ],
    };
    expect(references(s, "persist").map((x) => x.name)).toEqual([
      "persist",
      "save",
    ]);
    expect(rankFiles(s, "persist definition")[0].file.name).toBe("x.ts");
    expect(rankFiles(s, "谁调用 persist")[0].file.name).toBe("y.ts");
  });
  it("reuses unchanged Git blobs and drops deleted files", () => {
    const dir = mkdtempSync(join(tmpdir(), "scout-"));
    try {
      git(dir, "init");
      const commit = () => {
        git(dir, "add", "-A");
        git(
          dir,
          "-c",
          "user.name=Scout",
          "-c",
          "user.email=scout@example.org",
          "commit",
          "-m",
          "fixture",
        );
      };
      for (const name of ["a.ts", "b.ts", "c.ts"])
        writeFileSync(join(dir, name), "export const first=1");
      commit();
      const original = indexGit(dir, "a/b");
      writeFileSync(join(dir, "b.ts"), "export const next=2");
      rmSync(join(dir, "c.ts"));
      commit();
      const current = indexGit(dir, "a/b", "HEAD", original);
      expect(current.reused).toBe(1);
      expect(current.files.length).toBe(2);
      expect(references(current, "next")[0].file).toBe("b.ts");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }, 20000);
  it("discovers only read-only tools via an actual MCP stdio session", async () => {
    const client = new Client({ name: "test", version: "1" });
    try {
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ["--import", "tsx", "server/mcp.ts"],
        }),
      );
      const { tools } = await client.listTools();
      expect(tools.map((x) => x.name)).toEqual([
        "search_files",
        "find_references",
        "read_lines",
      ]);
      expect(tools.every((x) => x.annotations?.readOnlyHint)).toBe(true);
      const r = await client.callTool({
        name: "read_lines",
        arguments: { repo: "missing/fixture", path: "test", start: 1 },
      });
      expect(r.isError).toBe(true);
    } finally {
      await client.close();
    }
  }, 20000);
  it("adapts compatible chat responses and counts usage", async () => {
    const usage = vi.fn();
    const model = compatible(
      ollama(),
      "https://example.org/v1",
      "test",
      "",
      async () =>
        Response.json({
          choices: [{ message: { content: '{"action":"abstain"}' } }],
          usage: { prompt_tokens: 20, completion_tokens: 9 },
        }),
    );
    expect(await model.generate("budget?", [], true, usage)).toEqual({
      action: "abstain",
    });
    expect(usage).toHaveBeenCalledWith(20, 9);
  });
  it.skipIf(!process.env.SCOUT_TEST_DB)(
    "reads persisted vectors without recomputing after reconnect",
    async () => {
      const connection = process.env.SCOUT_TEST_DB!;
      const key = randomUUID();
      for (let i = 0; i < 2; i++) {
        const db = new Database(connection, process.env.SCOUT_TEST_REDIS);
        const embed = vi.fn(async () => [[1, 2, 3]]);
        try {
          const stored = db.persistent({ ...ollama(), embed });
          expect(await stored.embed([key])).toEqual([[1, 2, 3]]);
          expect((await stored.embed.similarity!([key, key]))[0]).toBeCloseTo(
            1,
          );
          expect(embed).toHaveBeenCalledTimes(1 - i);
        } finally {
          await db.close();
        }
      }
    },
  );
});
