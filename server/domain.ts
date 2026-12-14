export interface Issue {
  id: number;
  number: number;
  title: string;
  body: string;
  url: string;
  repo: string;
  repoUrl: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  comments: number;
  labels: string[];
  language: string | null;
  score: number;
  reasons: string[];
}

export interface Evidence {
  label: string;
  value: string;
  url: string;
}

export interface ResearchTraceEvent {
  id: number;
  type: "tool.started" | "tool.completed" | "tool.failed";
  tool: string;
  summary: string;
  at: string;
}

export interface RepositoryResearch {
  refreshedAt: string;
  issueState: string | null;
  issueUpdatedAt: string | null;
  repositoryArchived: boolean | null;
  defaultBranch: string | null;
  contributionGuide: { path: string; excerpt: string; url: string } | null;
  candidateFiles: Array<{ path: string; url: string }>;
  relatedPullRequests: Array<{
    number: number;
    title: string;
    url: string;
    updatedAt: string;
  }>;
  evidence: Evidence[];
  warnings: string[];
  trace: ResearchTraceEvent[];
}

export interface ContributionPlan {
  checkpoint?: import("./rag/agent.js").Checkpoint;
  runs?: import("./rag/agent.js").Run[];
  id: string;
  issue: Issue;
  createdAt: string;
  skill: string;
  goal: string;
  summary: string;
  steps: Array<{ title: string; detail: string; status: "todo" | "done" }>;
  evidence: Evidence[];
  warnings: string[];
  research?: RepositoryResearch;
}
