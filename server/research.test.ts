import { describe, expect, it, vi } from "vitest";
import type { Issue } from "./domain.js";
import { researchRepositoryIssue } from "./research.js";

const issue: Issue = {
  id: 1,
  number: 12,
  title: "Add keyboard navigation to command palette",
  body: "Detailed issue body",
  url: "https://github.com/acme/palette/issues/12",
  repo: "acme/palette",
  repoUrl: "https://github.com/acme/palette",
  author: "maintainer",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-10T00:00:00Z",
  comments: 2,
  labels: ["good first issue"],
  language: "TypeScript",
  score: 80,
  reasons: ["recent"],
};

describe("researchRepositoryIssue", () => {
  it("uses read-only GitHub tools and returns cited repository research with a trace", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/issues/12"))
        return Response.json({
          state: "open",
          updated_at: "2026-12-13T00:00:00Z",
          assignees: [],
        });
      if (url.pathname === "/repos/acme/palette")
        return Response.json({
          archived: false,
          default_branch: "main",
          pushed_at: "2026-12-13T00:00:00Z",
        });
      if (url.pathname.endsWith("/git/trees/main"))
        return Response.json({
          truncated: false,
          tree: [
            { path: "CONTRIBUTING.md", type: "blob" },
            { path: "src/keyboard.ts", type: "blob" },
            { path: "test/keyboard.test.ts", type: "blob" },
          ],
        });
      if (url.pathname.endsWith("/contents/CONTRIBUTING.md"))
        return Response.json({
          encoding: "base64",
          content: Buffer.from(
            "# Contributing\nRun npm test before opening a PR.",
          ).toString("base64"),
          html_url: "https://github.com/acme/palette/blob/main/CONTRIBUTING.md",
        });
      if (url.pathname.endsWith("/pulls"))
        return Response.json([
          {
            number: 19,
            title: "Add keyboard navigation to command palette",
            body: "Implements #12",
            html_url: "https://github.com/acme/palette/pull/19",
            updated_at: "2026-12-13T00:00:00Z",
          },
        ]);
      throw new Error(`Unexpected request ${url}`);
    });

    const research = await researchRepositoryIssue(issue, {
      fetcher,
      now: () => new Date("2026-12-14T00:00:00Z"),
    });
    expect(research.issueState).toBe("open");
    expect(research.repositoryArchived).toBe(false);
    expect(research.contributionGuide?.excerpt).toContain("Run npm test");
    expect(
      research.candidateFiles.some((file) => file.path.includes("keyboard")),
    ).toBe(true);
    expect(research.relatedPullRequests[0].number).toBe(19);
    expect(
      research.warnings.some((warning) => warning.includes("开放 PR")),
    ).toBe(true);
    expect(
      research.evidence.every((item) =>
        item.url.startsWith("https://github.com/"),
      ),
    ).toBe(true);
    expect(
      research.trace.filter((event) => event.type === "tool.completed"),
    ).toHaveLength(5);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it("warns for assigned or archived issues and rejects invalid repository identifiers", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/issues/12"))
        return Response.json({
          state: "open",
          updated_at: "2026-12-13T00:00:00Z",
          assignees: [{ login: "contributor" }],
        });
      if (path === "/repos/acme/palette")
        return Response.json({ archived: true, default_branch: "main" });
      if (path.endsWith("/git/trees/main"))
        return Response.json({ truncated: false, tree: [] });
      if (path.endsWith("/pulls")) return Response.json([]);
      throw new Error(`Unexpected request ${path}`);
    });
    const research = await researchRepositoryIssue(issue, { fetcher });
    expect(research.warnings.join(" ")).toContain("已分配");
    expect(research.warnings.join(" ")).toContain("已归档");
    await expect(
      researchRepositoryIssue(
        { ...issue, repo: "https://example.org" },
        { fetcher },
      ),
    ).rejects.toThrow("Invalid GitHub repository name");
    await expect(
      researchRepositoryIssue({ ...issue, repo: "../.." }, { fetcher }),
    ).rejects.toThrow("Invalid GitHub repository name");
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
