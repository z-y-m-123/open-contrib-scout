import { expect, test } from "@playwright/test";

const issue = {
  id: 721001,
  number: 48,
  title: "Add keyboard navigation to the command palette",
  body: "When using the command palette, keyboard users cannot move between the results. The expected behavior is that arrow keys move focus and Enter selects the current item. Please add a regression test as well. ".repeat(
    2,
  ),
  url: "https://github.com/very-long-github-owner/example-repository-name-that-needs-truncation/issues/48",
  repo: "very-long-github-owner/example-repository-name-that-needs-truncation",
  repoUrl:
    "https://github.com/very-long-github-owner/example-repository-name-that-needs-truncation",
  author: "maintainer",
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
  comments: 4,
  labels: ["good first issue", "accessibility"],
  language: "TypeScript",
  score: 82,
  reasons: ["标记为适合初次贡献", "最近两周内有更新", "标题描述了具体改动方向"],
};
const secondIssue = {
  ...issue,
  id: 721002,
  number: 49,
  title: "Document the plugin lifecycle for new contributors",
  labels: ["help wanted", "documentation"],
};

test.beforeEach(async ({ page }) => {
  let plans: Array<Record<string, any>> = [];
  await page.route("**/api/issues?**", (route) =>
    route.fulfill({
      json: { issues: [issue, secondIssue], total: 2, source: "test fixture" },
    }),
  );
  await page.route("**/api/plans**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET") return route.fulfill({ json: { plans } });
    if (url.pathname.endsWith("/ask")) {
      plans[0].runs = [
        {
          id: "run",
          mode: "answered",
          documents: 2,
          chunks: 4,
          durationMs: 250,
          at: new Date().toISOString(),
          question: request.postDataJSON().question,
          answer: "提交前运行测试。",
          source: 1,
          quote: "Run tests before submitting.",
          hits: [
            {
              name: "CONTRIBUTING.md",
              text: "Run tests before submitting.",
              url: "https://github.com/example/repo/blob/main/CONTRIBUTING.md#L1",
              bm25: 1,
              cosine: 0.6,
            },
          ],
          trace: [{ tool: "citation.verify", ms: 1, detail: "原文匹配" }],
          warnings: [],
        },
      ];
      return route.fulfill({ json: { plan: plans[0] } });
    }
    if (request.method() === "POST") {
      const input = request.postDataJSON() as {
        issue: typeof issue;
        skill: string;
        goal: string;
      };
      const plan = {
        id: "test-plan-1",
        issue: input.issue,
        skill: input.skill,
        goal: input.goal,
        createdAt: new Date().toISOString(),
        summary: `Contribution plan for ${input.issue.repo}`,
        warnings: [],
        evidence: [
          { label: "Issue", value: input.issue.title, url: input.issue.url },
        ],
        steps: [
          "Confirm task is available",
          "Read contribution guide",
          "Find source and tests",
          "Make a minimal change",
          "Run checks and review diff",
        ].map((title) => ({
          title,
          detail: `Verify ${title.toLowerCase()}.`,
          status: "todo",
        })),
        research: {
          refreshedAt: new Date().toISOString(),
          issueState: "open",
          issueUpdatedAt: input.issue.updatedAt,
          repositoryArchived: false,
          defaultBranch: "main",
          trace: [
            {
              id: 1,
              type: "tool.completed",
              tool: "github.get_issue",
              summary: "Refreshed issue status.",
              at: new Date().toISOString(),
            },
            {
              id: 2,
              type: "tool.completed",
              tool: "github.get_repository",
              summary: "Read repository status.",
              at: new Date().toISOString(),
            },
          ],
          evidence: [],
          warnings: [],
          relatedPullRequests: [],
          candidateFiles: [],
          contributionGuide: {
            path: "CONTRIBUTING.md",
            excerpt: "Run tests before submitting.",
            url: "https://github.com/example/repo/blob/main/CONTRIBUTING.md",
          },
        },
      };
      plans = [plan];
      return route.fulfill({ status: 201, json: { plan } });
    }
    if (request.method() === "PATCH") {
      const match = /\/api\/plans\/[^/]+\/steps\/(\d+)$/.exec(url.pathname);
      if (!match || !plans[0])
        return route.fulfill({ status: 404, json: { error: "Not found" } });
      plans[0].steps[Number(match[1])].status = request.postDataJSON<{
        status: "todo" | "done";
      }>().status;
      return route.fulfill({ json: { plan: plans[0] } });
    }
    return route.fulfill({ status: 405, json: { error: "Unsupported" } });
  });
});

test("creates a contribution plan, updates a checklist, and restores it after refresh", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".issue-card")).toHaveCount(2);
  await expect(
    page.getByText("Add keyboard navigation to the command palette").first(),
  ).toBeVisible();

  await page.locator(".plan-cta").click();
  await page.getByLabel("你熟悉的技术栈").fill("TypeScript / React");
  await page
    .getByLabel("你希望完成什么")
    .fill("Add keyboard behavior and a regression test");
  await page.getByRole("button", { name: "运行侦察并保存计划" }).click();
  await expect(page.locator(".step-row")).toHaveCount(5);
  await expect(page.locator(".research-panel")).toContainText("2 次工具调用");

  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().includes("/api/plans/"),
    ),
    page.locator(".step-row").first().click(),
  ]);
  await expect(page.locator(".step-done")).toHaveCount(1);

  await page.reload();
  await page.locator(".nav-item").nth(1).click();
  await expect(page.locator(".plan-workspace")).toBeVisible();
  await expect(page.locator(".step-done")).toHaveCount(1);
  await expect(page.getByText("证据来源")).toBeVisible();
});

test("keeps the discovery page within a narrow mobile viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".issue-card")).toHaveCount(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expect(page.locator(".detail-panel")).toBeVisible();
});

test("applies label filters to the visible issue shortlist", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".issue-card")).toHaveCount(2);
  await page.locator(".button-filter").click();
  await page.getByLabel("仅看 good first issue").check();
  await expect(page.locator(".issue-card")).toHaveCount(1);
  await expect(page.locator(".issue-card")).toContainText(
    "Add keyboard navigation",
  );
});

test("supports searching for issues in high-star repositories", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("仓库最低 Star 数").selectOption("5000");
  const search = page.waitForRequest((request) =>
    request.url().includes("minStars=5000"),
  );
  await page.getByRole("button", { name: "搜索" }).click();
  expect((await search).url()).toContain("minStars=5000");
  await expect(page.locator(".issue-card")).toHaveCount(2);
});

test("shows a cited answer, trace and history after a mobile refresh", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".plan-cta").click();
  await page.getByRole("button", { name: "运行侦察并保存计划" }).click();
  await page.getByRole("button", { name: "向仓库提问" }).click();
  await page.getByLabel("仓库问题").fill("提交前如何验证？");
  await page.getByRole("button", { name: "开始检索" }).click();
  await expect(page.locator(".rag-panel blockquote a")).toHaveAttribute(
    "href",
    /CONTRIBUTING.md#L1/,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator(".rag-panel")).toContainText("提交前运行测试。");
  await expect(page.locator(".rag-event")).toContainText("citation.verify");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("reviews historical misses and opens symbol evidence", async ({
  page,
}) => {
  await page.route("**/api/index/search", (route) =>
    route.fulfill({
      json: {
        commit: "abcd",
        files: 12,
        reused: 10,
        skipped: 0,
        results: [{ name: "lib/view.js", score: 4 }],
        references: [
          { file: "lib/view.js", kind: "definition", line: 5, name: "render" },
        ],
      },
    }),
  );
  await page.goto("/#agent");
  await page.getByText(/历史 PR 回放/).click();
  await page.getByText(/conditional revalidation/).click();
  await expect(
    page.getByText(/实际改动.*lib\/request.js.*req.fresh.js/),
  ).toBeVisible();
  await page.getByText(/代码索引 · 文件与调用关系/).click();
  await page.getByRole("button", { name: "查找定义与调用" }).click();
  await expect(page.getByText("lib/view.js L5")).toHaveAttribute(
    "href",
    /abcd\/lib\/view.js#L5/,
  );
});

test("explores bilingual diagrams with the keyboard and a narrow screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto("/#guide");
  await page.getByRole("button", { name: /代码检索/ }).click();
  const branch = page.getByRole("button", { name: /两路召回/ });
  await branch.press("Enter");
  await expect(branch).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".guide-detail a")).toHaveAttribute(
    "href",
    /rag\/retrieve.ts$/,
  );
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator(".guide-detail")).toContainText("BM25");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /Evaluation/ }).click();
  await page.getByRole("button", { name: /Misses/ }).click();
  await page.getByRole("button", { name: "简体中文" }).click();
  await expect(page.locator(".guide-detail")).toContainText("两例");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "进入仓库问答" }).click();
  await expect(page).toHaveURL(/#agent/);
});
