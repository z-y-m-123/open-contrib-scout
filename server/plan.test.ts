import { describe, expect, it } from "vitest";
import { createPlan } from "./plan.js";
import type { Issue } from "./domain.js";

const issue: Issue = {
  id: 1,
  number: 4,
  title: "Improve docs",
  body: "A".repeat(90),
  url: "https://github.com/a/b/issues/4",
  repo: "a/b",
  repoUrl: "https://github.com/a/b",
  author: "dev",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-10T00:00:00Z",
  comments: 2,
  labels: ["help wanted"],
  language: null,
  score: 60,
  reasons: ["active"],
};

describe("createPlan", () => {
  it("creates an actionable evidence-linked checklist without claiming to make changes", () => {
    const plan = createPlan(
      issue,
      { skill: "React", goal: "Add keyboard support" },
      new Date("2026-12-14T00:00:00Z"),
    );
    expect(plan.steps).toHaveLength(5);
    expect(plan.evidence.some((item) => item.url === issue.url)).toBe(true);
    expect(plan.summary).toContain("React");
    expect(plan.warnings).toHaveLength(0);
  });

  it("warns when public signals suggest the issue needs manual verification", () => {
    const plan = createPlan(
      { ...issue, body: "", comments: 40, updatedAt: "2025-01-01T00:00:00Z" },
      { skill: "TypeScript" },
    );
    expect(plan.warnings.length).toBeGreaterThanOrEqual(3);
  });
});
