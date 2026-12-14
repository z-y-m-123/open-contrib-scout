import { describe, expect, it } from "vitest";
import { rankIssues, scoreIssue, type ScorableIssue } from "./scoring.js";

const base: ScorableIssue = {
  id: 10,
  number: 5,
  title: "Add keyboard navigation",
  body: "A detailed issue description ".repeat(8),
  html_url: "https://github.com/acme/demo/issues/5",
  repository_url: "https://api.github.com/repos/acme/demo",
  user: { login: "maintainer" },
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  comments: 2,
  labels: [{ name: "good first issue" }],
};

describe("scoreIssue", () => {
  it("explains recommendation signals and rewards recent, well-described starter issues", () => {
    const result = scoreIssue(base, Date.parse("2026-12-14T00:00:00Z"));
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.reasons).toContain("标记为适合初次贡献");
    expect(result.repo).toBe("acme/demo");
  });

  it("reduces confidence for stale issues and long discussions", () => {
    const result = scoreIssue(
      { ...base, updated_at: "2024-01-01T00:00:00Z", comments: 40, labels: [] },
      Date.parse("2026-12-14T00:00:00Z"),
    );
    expect(result.score).toBeLessThan(40);
    expect(result.reasons.join(" ")).toContain("超过一年");
  });

  it("diversifies the feed so one repository cannot occupy the entire shortlist", () => {
    const issues = Array.from({ length: 5 }, (_, index) => ({
      ...base,
      id: index + 1,
      number: index + 1,
      repository_url: "https://api.github.com/repos/acme/one",
      updated_at: `2026-12-${String(10 - index).padStart(2, "0")}T00:00:00Z`,
    }));
    issues.push({
      ...base,
      id: 20,
      repository_url: "https://api.github.com/repos/acme/two",
    });
    const result = rankIssues(issues, {
      now: Date.parse("2026-12-14T00:00:00Z"),
      limit: 4,
      maxPerRepository: 2,
    });
    expect(result).toHaveLength(3);
    expect(result.filter((issue) => issue.repo === "acme/one")).toHaveLength(2);
    expect(result.some((issue) => issue.repo === "acme/two")).toBe(true);
  });
});
