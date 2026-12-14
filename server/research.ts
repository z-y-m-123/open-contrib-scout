import type {
  Evidence,
  Issue,
  RepositoryResearch,
  ResearchTraceEvent,
} from "./domain.js";

const stopWords = new Set([
  "add",
  "allow",
  "after",
  "also",
  "before",
  "from",
  "into",
  "make",
  "need",
  "only",
  "please",
  "should",
  "that",
  "them",
  "this",
  "with",
  "when",
  "where",
  "which",
  "would",
  "issue",
  "support",
  "improve",
  "update",
  "fix",
  "test",
]);

export interface ResearchOptions {
  token?: string;
  fetcher?: typeof fetch;
  now?: () => Date;
}

export async function researchRepositoryIssue(
  issue: Issue,
  options: ResearchOptions = {},
): Promise<RepositoryResearch> {
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(issue.repo);
  if (
    !match ||
    [".", ".."].includes(match[1]) ||
    [".", ".."].includes(match[2])
  )
    throw new Error("Invalid GitHub repository name");
  const [, owner, repository] = match;
  const repo = `${owner}/${repository}`;
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const trace: ResearchTraceEvent[] = [];
  const warnings: string[] = [];
  const evidence: Evidence[] = [];
  const apiHeaders: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "OpenContribScout/0.1",
  };
  if (options.token) apiHeaders.Authorization = `Bearer ${options.token}`;

  async function readTool<T>(
    tool: string,
    url: string,
    description: string,
  ): Promise<T> {
    const id = trace.length + 1;
    trace.push({
      id,
      type: "tool.started",
      tool,
      summary: description,
      at: now().toISOString(),
    });
    try {
      const response = await fetcher(url, {
        headers: apiHeaders,
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        const summary =
          response.status === 403
            ? "GitHub denied the request or rate limit was reached. Configure a read-only GITHUB_TOKEN and retry."
            : response.status === 404
              ? "The public issue or repository was not found. It may have been removed, renamed, or made private."
              : `GitHub returned ${response.status}`;
        trace.push({
          id,
          type: "tool.failed",
          tool,
          summary,
          at: now().toISOString(),
        });
        const error = new Error(`${tool} failed. ${summary}`);
        Object.assign(error, {
          status: response.status === 403 ? 429 : response.status,
        });
        throw error;
      }
      const data = (await response.json()) as T;
      trace.push({
        id,
        type: "tool.completed",
        tool,
        summary: description,
        at: now().toISOString(),
      });
      return data;
    } catch (error) {
      if (
        !trace.some((event) => event.id === id && event.type === "tool.failed")
      ) {
        trace.push({
          id,
          type: "tool.failed",
          tool,
          summary: "Network request failed before GitHub returned a result.",
          at: now().toISOString(),
        });
      }
      throw error;
    }
  }

  const api = "https://api.github.com";
  const issueUrl = `${api}/repos/${repo}/issues/${issue.number}`;
  const [freshIssue, repositoryData] = await Promise.all([
    readTool<{
      state?: string;
      updated_at?: string;
      assignees?: Array<{ login?: string }>;
      pull_request?: unknown;
    }>(
      "github.get_issue",
      issueUrl,
      `重新读取 ${repo}#${issue.number}，核对开放状态与负责人。`,
    ),
    readTool<{
      archived?: boolean;
      default_branch?: string;
      pushed_at?: string;
    }>(
      "github.get_repository",
      `${api}/repos/${repo}`,
      `读取 ${repo} 的默认分支、归档和最近推送信息。`,
    ),
  ]);

  const evidenceUrl = `https://github.com/${repo}/issues/${issue.number}`;
  const refreshedAt = now().toISOString();
  evidence.push({
    label: "Issue 最新状态",
    value: `${freshIssue.state ?? "unknown"} · 更新于 ${freshIssue.updated_at ?? "未知"}`,
    url: evidenceUrl,
  });
  evidence.push({
    label: "仓库状态",
    value: repositoryData.archived
      ? "仓库已归档"
      : `活跃仓库 · 默认分支 ${repositoryData.default_branch ?? "未知"}`,
    url: `https://github.com/${repo}`,
  });

  const state = (freshIssue.state ?? "").toLowerCase();
  if (state && state !== "open")
    warnings.push(
      `Issue 当前状态为 ${state}。开始贡献前请确认维护者仍接受相关改动。`,
    );
  if (freshIssue.assignees?.length)
    warnings.push(
      `Issue 已分配给 ${freshIssue.assignees
        .map((person) => person.login)
        .filter(Boolean)
        .join(", ")}。请先确认是否仍适合认领。`,
    );
  if (freshIssue.pull_request)
    warnings.push(
      "GitHub 将此条目标记为 Pull Request，建议重新确认候选任务类型。",
    );
  if (repositoryData.archived)
    warnings.push("仓库已归档，通常不会继续接受新贡献。");
  if (
    repositoryData.pushed_at &&
    Date.now() - Date.parse(repositoryData.pushed_at) > 365 * 86_400_000
  )
    warnings.push("仓库超过一年没有推送记录。提交前请确认项目仍在维护。");

  const branch = repositoryData.default_branch || "main";
  const treeUrl = `${api}/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const tree = await readTool<{
    truncated?: boolean;
    tree?: Array<{ path?: string; type?: string }>;
  }>(
    "github.get_repository_tree",
    treeUrl,
    `扫描 ${repo} 的路径，定位贡献指南和可能相关的代码/测试文件。`,
  );
  const paths = (tree.tree ?? [])
    .filter((item) => item.type === "blob" && typeof item.path === "string")
    .map((item) => item.path!);
  if (tree.truncated)
    warnings.push("GitHub 返回的仓库文件树已截断，相关文件搜索可能不完整。");

  const keywords = issueKeywords(issue.title);
  const candidateFiles = paths
    .filter((path) => path.split("/").length <= 7)
    .map((path) => ({ path, score: pathScore(path, keywords) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.path.length - b.path.length)
    .slice(0, 8)
    .map((item) => ({
      path: item.path,
      url: `https://github.com/${repo}/blob/${encodeURIComponent(branch)}/${item.path.split("/").map(encodeURIComponent).join("/")}`,
    }));
  for (const file of candidateFiles)
    evidence.push({ label: "可能相关文件", value: file.path, url: file.url });

  const guidePath =
    paths.find((path) => /^CONTRIBUTING(?:\.md|\.rst|\.txt)?$/i.test(path)) ??
    paths.find((path) =>
      /^\.github\/CONTRIBUTING(?:\.md|\.rst|\.txt)?$/i.test(path),
    );
  let contributionGuide: RepositoryResearch["contributionGuide"] = null;
  if (guidePath) {
    const contentsUrl = `${api}/repos/${repo}/contents/${guidePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`;
    const guide = await readTool<{
      content?: string;
      encoding?: string;
      html_url?: string;
    }>(
      "github.get_contribution_guide",
      contentsUrl,
      `读取 ${guidePath}，提取项目的贡献要求。`,
    );
    const text =
      guide.encoding === "base64" && guide.content
        ? Buffer.from(guide.content, "base64").toString("utf8")
        : "";
    const excerpt = text
      .replace(/\r/g, "")
      .split("\n")
      .filter((line) => line.trim())
      .slice(0, 18)
      .join("\n")
      .slice(0, 1600);
    contributionGuide = {
      path: guidePath,
      excerpt,
      url:
        guide.html_url ??
        `https://github.com/${repo}/blob/${encodeURIComponent(branch)}/${guidePath.split("/").map(encodeURIComponent).join("/")}`,
    };
    evidence.push({
      label: "贡献指南",
      value: guidePath,
      url: contributionGuide.url,
    });
  } else {
    warnings.push(
      "未在仓库根目录或 .github 目录找到常见的 CONTRIBUTING 文件名，请继续检查 README 或项目文档。",
    );
  }

  const pulls = await readTool<
    Array<{
      number: number;
      title: string;
      html_url: string;
      updated_at: string;
      body?: string | null;
    }>
  >(
    "github.list_open_pull_requests",
    `${api}/repos/${repo}/pulls?state=open&per_page=100`,
    `检查 ${repo} 当前开放的 Pull Request，寻找可能重复的工作。`,
  );
  const relatedPullRequests = pulls
    .map((pull) => ({
      pull,
      overlap: titleOverlap(issue.title, pull.title),
      direct: (pull.body ?? "").includes(`#${issue.number}`),
    }))
    .filter((item) => item.direct || item.overlap >= 0.34)
    .sort(
      (a, b) => Number(b.direct) - Number(a.direct) || b.overlap - a.overlap,
    )
    .slice(0, 5)
    .map((item) => ({
      number: item.pull.number,
      title: item.pull.title,
      url: item.pull.html_url,
      updatedAt: item.pull.updated_at,
    }));
  if (pulls.length >= 100)
    warnings.push("开放 PR 超过一次查询上限，重复工作检查结果可能不完整。");
  for (const pull of relatedPullRequests)
    evidence.push({
      label: "可能相关的开放 PR",
      value: `#${pull.number} ${pull.title}`,
      url: pull.url,
    });
  if (relatedPullRequests.length)
    warnings.push(
      "发现标题或描述可能相关的开放 PR。请先打开证据链接，确认是否已有相同实现。",
    );
  if (
    freshIssue.state === "open" &&
    !freshIssue.assignees?.length &&
    !relatedPullRequests.length
  )
    warnings.push(
      "本次检查未发现明显的重复开放 PR，仍需在提交前再次检查最新活动和维护者意见。",
    );

  return {
    refreshedAt,
    issueState: freshIssue.state ?? null,
    issueUpdatedAt: freshIssue.updated_at ?? null,
    repositoryArchived: repositoryData.archived ?? null,
    defaultBranch: repositoryData.default_branch ?? null,
    contributionGuide,
    candidateFiles,
    relatedPullRequests,
    evidence,
    warnings,
    trace,
  };
}

function issueKeywords(title: string): string[] {
  return title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4 && !stopWords.has(word));
}

function pathScore(path: string, keywords: string[]): number {
  const lower = path.toLowerCase();
  const matched = keywords.filter((word) => lower.includes(word)).length;
  const testSignal = /(^|\/)(__tests__|test|tests|spec)(\/|\.|$)/i.test(path)
    ? 1
    : 0;
  return matched * 2 + testSignal;
}

function titleOverlap(source: string, target: string): number {
  const sourceWords = new Set(issueKeywords(source));
  if (!sourceWords.size) return 0;
  const targetWords = issueKeywords(target);
  const matches = targetWords.filter((word) => sourceWords.has(word)).length;
  return matches / Math.max(sourceWords.size, 1);
}
