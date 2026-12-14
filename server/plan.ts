import { randomUUID } from "node:crypto";
import type { ContributionPlan, Issue } from "./domain.js";

export function createPlan(
  issue: Issue,
  input: { skill: string; goal?: string },
  now = new Date(),
): ContributionPlan {
  const skill = input.skill.trim() || "TypeScript";
  const goal =
    (input.goal ?? "").trim() || "完成一个范围清晰、符合项目约定的贡献";
  const warnings = [];
  if (issue.comments > 30)
    warnings.push(
      "讨论较长。提交代码前请先确认 issue 仍开放且没有正在进行中的 PR。",
    );
  if (Date.now() - Date.parse(issue.updatedAt) > 90 * 86_400_000)
    warnings.push(
      "Issue 超过 90 天没有更新。请先礼貌留言确认维护者仍接受该贡献。",
    );
  if (issue.body.length < 80)
    warnings.push("问题描述较短。建议先向维护者确认预期行为和验收标准。");

  return {
    id: randomUUID(),
    issue,
    createdAt: now.toISOString(),
    skill,
    goal,
    summary: `围绕 ${issue.repo}#${issue.number} 制定贡献计划，以 ${skill} 技能和“${goal}”为目标。计划仅根据公开 issue 信号生成，开始实现前仍需人工核对仓库现状。`,
    steps: [
      {
        title: "确认任务仍可认领",
        detail:
          "检查 issue 是否开放、是否已有关联 PR，并在需要时先与维护者沟通。",
        status: "todo",
      },
      {
        title: "阅读贡献约定",
        detail: `查看 ${issue.repo} 的 CONTRIBUTING、开发文档和代码风格约定。`,
        status: "todo",
      },
      {
        title: "定位相关代码与测试",
        detail: `结合 issue 关键词，在仓库中定位 ${skill} 相关实现、测试及相邻模块。`,
        status: "todo",
      },
      {
        title: "制定最小改动方案",
        detail: `把“${goal}”拆成可验证的小改动，先复现或补充测试，再实现修复。`,
        status: "todo",
      },
      {
        title: "本地验证并准备 PR",
        detail:
          "运行项目要求的测试和检查，审阅 diff，写清动机、改动和验证结果后再由你手动提交。",
        status: "todo",
      },
    ],
    evidence: [
      { label: "Issue 标题", value: issue.title, url: issue.url },
      {
        label: "Issue 活跃度",
        value: `最近更新 ${new Date(issue.updatedAt).toLocaleDateString("zh-CN")} · ${issue.comments} 条讨论`,
        url: issue.url,
      },
      { label: "仓库", value: issue.repo, url: issue.repoUrl },
      ...issue.labels.slice(0, 3).map((label) => ({
        label: "Issue 标签",
        value: label,
        url: issue.url,
      })),
    ],
    warnings,
  };
}
