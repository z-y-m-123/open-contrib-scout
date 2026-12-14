import type { Issue } from "./domain.js";

export interface ScorableIssue {
  id: number;
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  repository_url: string;
  user?: { login?: string };
  created_at: string;
  updated_at: string;
  comments: number;
  labels?: Array<{ name?: string }>;
  pull_request?: unknown;
}

export function scoreIssue(raw: ScorableIssue, now = Date.now()): Issue {
  const labels = (raw.labels ?? [])
    .map((label) => label.name ?? "")
    .filter(Boolean);
  const lower = labels.map((label) => label.toLowerCase());
  const ageDays = Math.max(0, (now - Date.parse(raw.updated_at)) / 86_400_000);
  const reasons: string[] = [];
  const title = raw.title.toLowerCase();
  const body = raw.body ?? "";
  let score = 20;

  if (
    lower.some(
      (label) =>
        label.includes("good first issue") || label.includes("beginner"),
    )
  ) {
    score += 24;
    reasons.push("标记为适合初次贡献");
  } else if (lower.some((label) => label.includes("help wanted"))) {
    score += 14;
    reasons.push("维护者正在寻求社区帮助");
  }
  if (ageDays <= 14) {
    score += 18;
    reasons.push("最近两周内有更新");
  } else if (ageDays <= 30) {
    score += 14;
    reasons.push("最近 30 天内有更新");
  } else if (ageDays <= 90) {
    score += 7;
    reasons.push("最近 90 天内有更新");
  }
  if ((raw.comments ?? 0) >= 1 && (raw.comments ?? 0) <= 15) {
    score += 6;
    reasons.push("已有适量讨论，可参考维护者反馈");
  } else if ((raw.comments ?? 0) === 0) {
    score += 2;
    reasons.push("目前讨论较少，认领前宜先留言确认");
  }
  if (body.trim().length >= 200 && body.trim().length <= 8000) {
    score += 10;
    reasons.push("问题描述包含较完整的上下文");
  } else if (body.trim().length >= 80) {
    score += 4;
    reasons.push("问题提供了一些背景信息");
  }
  if (
    /(add|fix|support|improve|update|handle|allow|prevent|document|test|keyboard|crash|error|bug|修复|支持|增加|改进|更新|处理|文档|测试)/i.test(
      title,
    )
  ) {
    score += 10;
    reasons.push("标题描述了具体改动方向");
  }
  if ((raw.comments ?? 0) > 25) {
    score -= 10;
    reasons.push("讨论较长，建议先确认问题仍未解决");
  }
  if (ageDays > 365) {
    score -= 18;
    reasons.push("超过一年没有更新，推荐前需重新核实");
  }
  if (
    /introduce .* to the world|spread the word|help us .* launch/i.test(title)
  ) {
    score -= 18;
    reasons.push("标题看起来更像宣传或招募，建议先核对是否为明确的代码任务");
  }
  if (reasons.length === 0)
    reasons.push("当前信号有限，建议先阅读 issue 和项目贡献指南");

  const repo = raw.repository_url.replace("https://api.github.com/repos/", "");
  return {
    id: raw.id,
    number: raw.number,
    title: raw.title,
    body: raw.body ?? "",
    url: raw.html_url,
    repo,
    repoUrl: `https://github.com/${repo}`,
    author: raw.user?.login ?? "unknown",
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    comments: raw.comments ?? 0,
    labels,
    language: null,
    score: Math.max(0, Math.min(100, score)),
    reasons,
  };
}

export function rankIssues(
  rawIssues: ScorableIssue[],
  options: { now?: number; limit?: number; maxPerRepository?: number } = {},
): Issue[] {
  const limit = options.limit ?? 24;
  const maxPerRepository = options.maxPerRepository ?? 2;
  const ranked = rawIssues
    .filter((issue) => !issue.pull_request)
    .map((issue) => scoreIssue(issue, options.now))
    .sort(
      (a, b) =>
        b.score - a.score || Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    );
  const selected: Issue[] = [];
  const counts = new Map<string, number>();
  for (const issue of ranked) {
    const count = counts.get(issue.repo) ?? 0;
    if (count >= maxPerRepository) continue;
    selected.push(issue);
    counts.set(issue.repo, count + 1);
    if (selected.length >= limit) break;
  }
  return selected;
}
