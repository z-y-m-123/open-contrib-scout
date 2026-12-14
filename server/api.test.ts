import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer } from "./index.js";
import { MemoryPlanStore } from "./store.js";
import type { ScorableIssue } from "./scoring.js";

const issue: ScorableIssue = {
  id: 1,
  number: 8,
  title: "Improve focus management",
  body: "Detailed description. ".repeat(12),
  html_url: "https://github.com/example/project/issues/8",
  repository_url: "https://api.github.com/repos/example/project",
  user: { login: "maintainer" },
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z",
  comments: 3,
  labels: [{ name: "good first issue" }],
};

const servers: Array<ReturnType<ReturnType<typeof createServer>["listen"]>> =
  [];
function fakeGitHubFetch(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    let data: unknown;
    if (url.pathname === "/search/issues")
      data = { total_count: 1, items: [issue] };
    else if (url.pathname.endsWith("/issues/8"))
      data = {
        state: "open",
        updated_at: "2026-12-13T00:00:00Z",
        assignees: [],
      };
    else if (url.pathname === "/repos/example/project")
      data = {
        archived: false,
        default_branch: "main",
        pushed_at: "2026-12-13T00:00:00Z",
      };
    else if (url.pathname.endsWith("/git/trees/main"))
      data = {
        truncated: false,
        tree: [
          { path: "CONTRIBUTING.md", type: "blob" },
          { path: "src/focus.ts", type: "blob" },
          { path: "test/focus.test.ts", type: "blob" },
        ],
      };
    else if (url.pathname.endsWith("/contents/CONTRIBUTING.md"))
      data = {
        encoding: "base64",
        content: Buffer.from("Run tests before submitting.").toString("base64"),
        html_url:
          "https://github.com/example/project/blob/main/CONTRIBUTING.md",
      };
    else if (url.pathname.endsWith("/pulls")) data = [];
    else throw new Error(`Unexpected GitHub request ${url}`);
    return Response.json(data);
  }) as typeof fetch;
}

async function start(fetcher: typeof fetch = fakeGitHubFetch()) {
  const server = createServer({ store: new MemoryPlanStore(), fetcher }).listen(
    0,
  );
  servers.push(server);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No server address");
  return `http://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map(
        (server) =>
          new Promise<void>((resolve) => server.close(() => resolve())),
      ),
  );
});

describe("OpenContrib Scout API", () => {
  it("searches GitHub and returns ranked issue signals", async () => {
    const fetcher = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ total_count: 1, items: [issue] }), {
          status: 200,
        }),
    );
    const base = await start(fetcher);
    const response = await fetch(
      `${base}/api/issues?language=TypeScript&q=accessibility&minStars=5000`,
    );
    const data = (await response.json()) as {
      issues: Array<{ score: number; repo: string }>;
      total: number;
    };
    expect(response.status).toBe(200);
    expect(data.total).toBe(1);
    expect(data.issues[0].repo).toBe("example/project");
    expect(data.issues[0].score).toBeGreaterThan(70);
    const url = new URL(fetcher.mock.calls[0][0] as string);
    expect(url.searchParams.get("q")).toContain("language:TypeScript");
    expect(url.searchParams.get("q")).toContain("accessibility");
    expect(url.searchParams.get("q")).toContain("stars:>=5000");
    expect(url.searchParams.get("q")).toContain(
      'label:"good first issue","help wanted"',
    );
  });

  it("validates plan input and persists checklist updates", async () => {
    const base = await start();
    const search = await fetch(`${base}/api/issues`);
    const { issues } = (await search.json()) as { issues: unknown[] };
    const created = await fetch(`${base}/api/plans`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        issue: issues[0],
        skill: "React",
        goal: "Improve keyboard behavior",
      }),
    });
    expect(created.status).toBe(201);
    const { plan } = (await created.json()) as {
      plan: {
        id: string;
        steps: Array<{ status: string }>;
        research: {
          trace: unknown[];
          contributionGuide: { path: string } | null;
        };
      };
    };
    expect(plan.research.trace.length).toBeGreaterThan(0);
    expect(plan.research.contributionGuide?.path).toBe("CONTRIBUTING.md");
    const ask = (question: string) =>
      fetch(`${base}/api/plans/${plan.id}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
    expect((await ask(" ")).status).toBe(400);
    const result = await (await ask("Run tests")).json();
    expect(result.plan.runs[0].mode).toBe("extracts");
    expect(result.plan.runs[0].hits[0].url).toContain("CONTRIBUTING.md#L1");
    const updated = await fetch(`${base}/api/plans/${plan.id}/steps/0`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    });
    expect(updated.status).toBe(200);
    const saved = await fetch(`${base}/api/plans`);
    const plans = (await saved.json()) as {
      plans: Array<{ steps: Array<{ status: string }> }>;
    };
    expect(plans.plans[0].steps[0].status).toBe("done");
    expect(plans.plans[0]).toHaveProperty("runs.0.question", "Run tests");
  });

  it("preserves a basic plan and clearly warns when repository research is rate limited", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (new URL(String(input)).pathname === "/search/issues")
        return Response.json({ total_count: 1, items: [issue] });
      return new Response(JSON.stringify({ message: "rate limit exceeded" }), {
        status: 403,
      });
    }) as typeof fetch;
    const base = await start(fetcher);
    const search = await fetch(`${base}/api/issues`);
    const { issues } = (await search.json()) as { issues: unknown[] };
    const created = await fetch(`${base}/api/plans`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issue: issues[0], skill: "React" }),
    });
    expect(created.status).toBe(201);
    const { plan } = (await created.json()) as {
      plan: { research?: unknown; warnings: string[] };
    };
    expect(plan.research).toBeUndefined();
    expect(plan.warnings.join(" ")).toContain("仓库侦察未能完成");
    expect(plan.warnings.join(" ")).toContain("GITHUB_TOKEN");
  });

  it("surfaces GitHub rate-limit errors without returning a blank success response", async () => {
    const base = await start(
      vi.fn(
        async (_input: RequestInfo | URL, _init?: RequestInit) =>
          new Response(JSON.stringify({ message: "rate limit exceeded" }), {
            status: 403,
            headers: {
              "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 60),
            },
          }),
      ),
    );
    const response = await fetch(`${base}/api/issues`);
    const body = (await response.json()) as { error: string };
    expect(response.status).toBe(429);
    expect(body.error).toContain("rate limit");
  });
});
