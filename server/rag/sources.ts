import type { ContributionPlan } from "../domain.js";
import type { Document } from "./retrieve.js";

const safePath = (path: string) =>
  path
    .split("/")
    .every((s) => s && s !== "." && s !== ".." && !s.includes("\\"));

export async function sources(
  plan: ContributionPlan,
  fetcher: typeof fetch,
  token?: string,
  prOnly = false,
) {
  const { issue, research } = plan;
  const repo = issue.repo;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !safePath(repo))
    throw new Error("Invalid GitHub repository");
  const base = "https://github.com/" + repo;
  const docs: Document[] = [
    {
      kind: "issue",
      name: "Issue #" + issue.number,
      url: base + "/issues/" + issue.number,
      text: issue.title + "\n" + issue.body,
    },
  ];
  for (const pr of research?.relatedPullRequests.slice(0, 5) ?? []) {
    docs.push({
      kind: "pr",
      name: "PR #" + pr.number,
      url: base + "/pull/" + pr.number,
      text: pr.title,
    });
  }
  if (prOnly) return { docs: docs.filter((d) => d.kind === "pr"), failed: 0 };
  const guide = research?.contributionGuide;
  const branch = encodeURIComponent(research?.defaultBranch || "main");
  const paths = new Set<string>();
  const ext =
    /\.(?:[cm]?[jt]sx?|py|rs|go|java|rb|vue|svelte|cpp|css|html|md|kt|swift)$/i;
  // Prefer explicit paths in the report over guesses from title keywords.
  for (const match of issue.body.matchAll(
    /(?:^|[\s\x60(])([\w.-]+(?:\/[\w.-]+)+)(?=[:\s\x60),]|$)/gm,
  )) {
    if (ext.test(match[1]) && safePath(match[1])) paths.add(match[1]);
  }
  for (const { path } of research?.candidateFiles ?? [])
    if (ext.test(path) && safePath(path)) paths.add(path);
  const files = [guide?.path ?? "README.md", ...[...paths].slice(0, 3)];
  const loaded = await Promise.all(
    [...new Set(files)].filter(safePath).map(async (path) => {
      const encoded = path.split("/").map(encodeURIComponent).join("/");
      const url = base + "/blob/" + branch + "/" + encoded;
      try {
        const response = await fetcher(
          "https://api.github.com/repos/" +
            repo +
            "/contents/" +
            encoded +
            "?ref=" +
            branch,
          {
            headers: token ? { Authorization: "Bearer " + token } : {},
            signal: AbortSignal.timeout(6500),
            redirect: "error",
          },
        );
        if (!response.ok) throw new Error();
        const file = (await response.json()) as {
          content?: string;
          encoding?: string;
        };
        if (
          file.encoding !== "base64" ||
          !file.content ||
          file.content.length > 1_500_000
        )
          throw new Error();
        const text = Buffer.from(file.content, "base64").toString("utf8");
        if (!text.trim() || text.includes("\0")) throw new Error();
        const doc: Document = {
          name: path,
          url,
          kind: path === files[0] ? "guide" : "code",
          text: text.slice(0, 24000),
        };
        return doc;
      } catch {
        return null;
      }
    }),
  );
  for (const doc of loaded) if (doc) docs.push(doc);
  if (!loaded[0] && guide?.excerpt) {
    // The stored excerpt had blank lines stripped. Its original line numbers are unknown.
    docs.push({
      kind: "guide",
      excerpt: true,
      name: guide.path + " (摘录)",
      url:
        base +
        "/blob/" +
        branch +
        "/" +
        guide.path.split("/").map(encodeURIComponent).join("/"),
      text: guide.excerpt,
    });
  }
  return { docs, failed: loaded.filter((d) => !d).length };
}
