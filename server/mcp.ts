import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadIndex, rankFiles, references } from "./rag/repository.js";

const server = new McpServer({ name: "open-contrib-scout", version: "0.2.0" });
const repo = z
  .string()
  .max(180)
  .regex(/^[\w.-]+\/[\w.-]+$/);
const result = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});
async function read(name: string) {
  const snapshot = await loadIndex(name);
  if (!snapshot)
    throw Error("Index this public repository with npm run index:code first.");
  return snapshot;
}
server.registerTool(
  "search_files",
  {
    description: "Rank indexed JS/TS files for a task",
    inputSchema: { repo, query: z.string().min(2).max(320) },
    annotations: { readOnlyHint: true },
  },
  async ({ repo, query }) => {
    const s = await read(repo);
    return result({
      commit: s.commit,
      files: rankFiles(s, query)
        .slice(0, 10)
        .map((x) => ({ path: x.file.name, score: x.score })),
    });
  },
);
server.registerTool(
  "find_references",
  {
    description: "List symbol definitions and possible call sites by name",
    inputSchema: { repo, symbol: z.string().min(1).max(128) },
    annotations: { readOnlyHint: true },
  },
  async ({ repo, symbol }) => {
    const s = await read(repo);
    return result({
      commit: s.commit,
      results: references(s, symbol).slice(0, 100),
    });
  },
);
server.registerTool(
  "read_lines",
  {
    description: "Read a bounded range from an indexed source file",
    inputSchema: {
      repo,
      path: z.string().max(500),
      start: z.number().int().positive(),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ repo, path, start }) => {
    const s = await read(repo);
    const f = s.files.find((x) => x.name === path);
    if (!f) throw Error("Not indexed");
    return result({
      commit: s.commit,
      path,
      start,
      text: f.text
        .split("\n")
        .slice(start - 1, start + 49)
        .join("\n")
        .slice(0, 5000),
    });
  },
);
await server.connect(new StdioServerTransport());
