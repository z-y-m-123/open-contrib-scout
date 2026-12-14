import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Network,
  ArrowUpRight,
  BadgeCheck,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Code2,
  ExternalLink,
  FileCode2,
  Filter,
  GitPullRequest,
  Github,
  Globe2,
  Layers3,
  LoaderCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type { ContributionPlan, Issue } from "../../server/domain";
import { AgentPanel } from "./AgentPanel";
import { Replay } from "./Replay";
import { Guide } from "./Guide";

const API = "/api";
const languages = [
  "全部语言",
  "TypeScript",
  "Python",
  "JavaScript",
  "Go",
  "Rust",
  "Java",
];

function App() {
  const [tab, setTab] = useState<"discover" | "plans" | "agent" | "guide">(
    location.hash === "#guide"
      ? "guide"
      : location.hash.startsWith("#agent")
        ? "agent"
        : "discover",
  );
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("TypeScript");
  const [minStars, setMinStars] = useState("0");
  const [issues, setIssues] = useState<Issue[]>([]);
  const [plans, setPlans] = useState<ContributionPlan[]>([]);
  const [selected, setSelected] = useState<Issue | null>(null);
  const [activePlan, setActivePlan] = useState<ContributionPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchCount, setSearchCount] = useState(0);
  const [skill, setSkill] = useState("TypeScript / React");
  const [goal, setGoal] = useState("");
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [labelFilters, setLabelFilters] = useState<string[]>([]);
  const [recentOnly, setRecentOnly] = useState(false);

  const fetchIssues = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (language !== "全部语言") params.set("language", language);
      if (minStars !== "0") params.set("minStars", minStars);
      const response = await fetch(`${API}/issues?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "暂时无法读取 GitHub");
      setIssues(data.issues);
      setSearchCount(data.total);
      setSelected(
        (current) =>
          data.issues.find((issue: Issue) => issue.id === current?.id) ??
          data.issues[0] ??
          null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "网络连接失败");
    } finally {
      setLoading(false);
    }
  };

  const fetchPlans = async () => {
    try {
      const response = await fetch(`${API}/plans`);
      const data = await response.json();
      if (response.ok) {
        setPlans(data.plans);
        setActivePlan(
          (current) =>
            current ??
            data.plans.find(
              (p: ContributionPlan) => p.id === location.hash.split("/")[1],
            ) ??
            data.plans[0] ??
            null,
        );
      }
    } catch {
      /* preserve the current view when local storage is unavailable */
    }
  };

  useEffect(() => {
    void fetchIssues();
    void fetchPlans();
  }, []);

  useEffect(() => {
    if (tab === "guide") history.replaceState(null, "", "#guide");
    else if (tab === "agent") {
      if (activePlan) history.replaceState(null, "", "#agent/" + activePlan.id);
      else if (!location.hash.startsWith("#agent/"))
        history.replaceState(null, "", "#agent");
    } else if (location.hash.startsWith("#agent") || location.hash === "#guide")
      history.replaceState(null, "", location.pathname + location.search);
  }, [tab, activePlan]);

  const stats = useMemo(
    () => ({
      high: issues.filter((issue) => issue.score >= 70).length,
      active: issues.filter(
        (issue) => Date.now() - Date.parse(issue.updatedAt) < 30 * 86_400_000,
      ).length,
      plans: plans.length,
    }),
    [issues, plans],
  );
  const displayIssues = useMemo(
    () =>
      issues.filter((issue) => {
        const matchesLabel =
          labelFilters.length === 0 ||
          issue.labels.some((label) =>
            labelFilters.includes(label.toLowerCase()),
          );
        const matchesRecency =
          !recentOnly ||
          Date.now() - Date.parse(issue.updatedAt) < 30 * 86_400_000;
        return matchesLabel && matchesRecency;
      }),
    [issues, labelFilters, recentOnly],
  );

  useEffect(() => {
    if (!displayIssues.some((issue) => issue.id === selected?.id))
      setSelected(displayIssues[0] ?? null);
  }, [displayIssues, selected?.id]);

  const createContributionPlan = async () => {
    if (!selected) return;
    setCreating(true);
    try {
      const response = await fetch(`${API}/plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issue: selected, skill, goal }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "计划创建失败");
      setPlans((current) => [
        data.plan,
        ...current.filter((plan) => plan.id !== data.plan.id),
      ]);
      setActivePlan(data.plan);
      setShowCreate(false);
      setTab("plans");
      setToast("贡献计划已保存");
    } catch (err) {
      setToast(err instanceof Error ? err.message : "创建失败");
    } finally {
      setCreating(false);
      window.setTimeout(() => setToast(""), 2800);
    }
  };

  const toggleStep = async (plan: ContributionPlan, index: number) => {
    const status = plan.steps[index].status === "done" ? "todo" : "done";
    const response = await fetch(`${API}/plans/${plan.id}/steps/${index}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await response.json();
    if (!response.ok) {
      setToast(data.error ?? "更新失败");
      return;
    }
    setPlans((current) =>
      current.map((item) => (item.id === plan.id ? data.plan : item)),
    );
    setActivePlan((current) => (current?.id === plan.id ? data.plan : current));
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <GitPullRequest size={20} strokeWidth={2.2} />
          </div>
          <div>
            <div className="brand-name">
              OpenContrib <span>Scout</span>
            </div>
            <div className="brand-caption">OPEN SOURCE RESEARCH</div>
          </div>
        </div>
        <div className="workspace-switch">
          <div className="workspace-icon">Y</div>
          <div className="workspace-copy">
            <b>个人工作区</b>
            <small>开源贡献者</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="side-label">工作台</div>
        <button
          className={`nav-item ${tab === "discover" ? "selected" : ""}`}
          onClick={() => setTab("discover")}
        >
          <Search size={17} />
          <span>发现任务</span>
          <span className="nav-count">{issues.length || "—"}</span>
        </button>
        <button
          className={`nav-item ${tab === "plans" ? "selected" : ""}`}
          onClick={() => setTab("plans")}
        >
          <Layers3 size={17} />
          <span>贡献计划</span>
          {plans.length > 0 && (
            <span className="nav-count">{plans.length}</span>
          )}
        </button>
        <button
          className={`nav-item ${tab === "agent" ? "selected" : ""}`}
          aria-label="仓库问答"
          onClick={() => setTab("agent")}
        >
          <Bot size={17} />
          <span>仓库问答</span>
          <span className="nav-count">RAG</span>
        </button>
        <button
          className={`nav-item ${tab === "guide" ? "selected" : ""}`}
          aria-label="项目图解"
          title="项目图解"
          onClick={() => setTab("guide")}
        >
          <Network size={17} />
          <span>项目图解</span>
        </button>
        <div className="sidebar-bottom">
          <div className="quota-card">
            <div className="quota-top">
              <div className="quota-icon">
                <Sparkles size={15} />
              </div>
              <span>本地优先</span>
              <CircleHelp size={14} />
            </div>
            <p>公开 issue 信号用于推荐，计划保存在本机。</p>
            <div className="quota-line">
              <span style={{ width: `${Math.min(plans.length * 12, 100)}%` }} />
            </div>
            <small>{plans.length} 个已保存计划</small>
          </div>
          <div className="profile">
            <div className="avatar">YG</div>
            <div className="profile-info">
              <b>贡献者</b>
              <small>Free workspace</small>
            </div>
            <button
              className="icon-button"
              title="设置"
              onClick={() => setToast("更多设置将在后续版本提供")}
            >
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>个人工作区</span>
            <ChevronRight size={14} />
            <b>
              {tab === "discover"
                ? "发现任务"
                : tab === "agent"
                  ? "仓库问答"
                  : tab === "guide"
                    ? "项目图解"
                    : "贡献计划"}
            </b>
          </div>
          <div className="top-actions">
            <div className="live-label">
              <span className="live-dot" />{" "}
              {tab === "discover" ? "GitHub 搜索" : "本机工作区"}
            </div>
            <a
              className="github-link"
              href="https://github.com/z-y-m-123/open-contrib-scout"
              target="_blank"
              rel="noreferrer"
            >
              <Github size={17} />
              <span>GitHub</span>
              <ExternalLink size={13} />
            </a>
          </div>
        </header>

        {tab === "guide" ? (
          <Guide openAgent={() => setTab("agent")} />
        ) : tab === "discover" ? (
          <>
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="eyebrow-line" /> OPEN SOURCE CONTRIBUTIONS
                </div>
                <h1>
                  找到值得做的，<em>开始贡献。</em>
                </h1>
                <p>
                  从真实开源项目的公开 Issue
                  中，筛选适合你的任务。每条推荐都有迹可循。
                </p>
                <div className="hero-trust">
                  <span>
                    <ShieldCheck size={14} /> 公开数据
                  </span>
                  <i />
                  <span>
                    <BadgeCheck size={14} /> 可解释评分
                  </span>
                  <i />
                  <span>
                    <Globe2 size={14} /> 面向全球社区
                  </span>
                </div>
              </div>
              <div className="hero-art">
                <div className="orbit orbit-one" />
                <div className="orbit orbit-two" />
                <div className="orbit-center">
                  <GitPullRequest size={27} />
                </div>
                <div className="float-card float-top">
                  <span className="float-spark">
                    <Sparkles size={12} />
                  </span>{" "}
                  新机会已发现
                </div>
                <div className="float-card float-bottom">
                  <div className="mini-bars">
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                  <b>信号评分</b>
                  <strong>86</strong>
                </div>
                <div className="float-node node-a">
                  <Code2 size={13} />
                </div>
                <div className="float-node node-b">
                  <Github size={13} />
                </div>
                <div className="float-node node-c">
                  <Check size={13} />
                </div>
              </div>
            </section>

            <section className="metrics">
              <div className="metric-card">
                <div className="metric-label">
                  候选任务{" "}
                  <span>
                    <Layers3 size={14} />
                  </span>
                </div>
                <div className="metric-value">
                  {loading ? "—" : searchCount.toLocaleString()}
                  <small> 条公开 Issue</small>
                </div>
                <div className="metric-note">
                  <span className="note-neutral">GitHub Search API</span>
                  <span>当前查询</span>
                </div>
              </div>
              <div className="metric-card">
                <div className="metric-label">
                  高可行动性{" "}
                  <span>
                    <Sparkles size={14} />
                  </span>
                </div>
                <div className="metric-value">
                  {loading ? "—" : stats.high}
                  <small> 条值得优先查看</small>
                </div>
                <div className="metric-note">
                  <span className="note-up">
                    <ArrowUpRight size={13} /> ≥ 70 分
                  </span>
                  <span>信号评分</span>
                </div>
              </div>
              <div className="metric-card">
                <div className="metric-label">
                  近期有更新{" "}
                  <span>
                    <Clock3 size={14} />
                  </span>
                </div>
                <div className="metric-value">
                  {loading ? "—" : stats.active}
                  <small> 条近 30 天活跃</small>
                </div>
                <div className="metric-note">
                  <span className="note-active">
                    <span className="live-dot" /> 持续维护
                  </span>
                  <span>社区动态</span>
                </div>
              </div>
              <div className="metric-card metric-callout">
                <div className="metric-label">
                  你的贡献计划{" "}
                  <span>
                    <GitPullRequest size={14} />
                  </span>
                </div>
                <div className="metric-value">
                  {stats.plans}
                  <small> 个已保存</small>
                </div>
                <button onClick={() => setTab("plans")}>
                  查看计划 <ArrowUpRight size={14} />
                </button>
              </div>
            </section>

            <section className="explore-section">
              <div className="section-heading">
                <div>
                  <div className="section-kicker">
                    DISCOVERY FEED <span>·</span> 持续更新
                  </div>
                  <h2>近期有信号的开源任务</h2>
                  <p>综合新手标签、更新时间、讨论情况和描述完整度排序。</p>
                </div>
                <div className="heading-actions">
                  <button
                    className="button-quiet"
                    onClick={() =>
                      setToast(
                        "评分由公开标签、更新时间、讨论量和描述完整度构成",
                      )
                    }
                  >
                    <CircleHelp size={15} /> 评分规则
                  </button>
                  <button className="button-outline" onClick={fetchIssues}>
                    <Activity size={15} /> 刷新数据
                  </button>
                </div>
              </div>
              <form
                className="search-toolbar"
                onSubmit={(event) => {
                  event.preventDefault();
                  void fetchIssues();
                }}
              >
                <div className="search-box">
                  <Search size={17} />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索仓库主题、Issue 关键词…"
                  />
                  <kbd>↵</kbd>
                </div>
                <div className="select-wrap">
                  <Code2 size={15} />
                  <select
                    value={language}
                    onChange={(event) => setLanguage(event.target.value)}
                  >
                    {languages.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} />
                </div>
                <div className="select-wrap stars-select">
                  <Star size={14} />
                  <select
                    aria-label="仓库最低 Star 数"
                    value={minStars}
                    onChange={(event) => setMinStars(event.target.value)}
                  >
                    <option value="0">不限 Star</option>
                    <option value="1000">≥ 1k Stars</option>
                    <option value="5000">≥ 5k Stars</option>
                    <option value="10000">≥ 10k Stars</option>
                  </select>
                  <ChevronDown size={14} />
                </div>
                <div className="filter-wrap">
                  <button
                    className="button-filter"
                    type="button"
                    aria-expanded={filtersOpen}
                    onClick={() => setFiltersOpen((open) => !open)}
                  >
                    <Filter size={15} /> 筛选{" "}
                    <span className="filter-pill">
                      {labelFilters.length + Number(recentOnly) || 2}
                    </span>
                  </button>
                  {filtersOpen && (
                    <div className="filter-popover">
                      <b>细化候选任务</b>
                      <small>基础查询已排除已关闭和已分配的 Issue。</small>
                      <label>
                        <input
                          type="checkbox"
                          checked={labelFilters.includes("good first issue")}
                          onChange={() =>
                            setLabelFilters((current) =>
                              current.includes("good first issue")
                                ? current.filter(
                                    (label) => label !== "good first issue",
                                  )
                                : [...current, "good first issue"],
                            )
                          }
                        />{" "}
                        仅看 good first issue
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={labelFilters.includes("help wanted")}
                          onChange={() =>
                            setLabelFilters((current) =>
                              current.includes("help wanted")
                                ? current.filter(
                                    (label) => label !== "help wanted",
                                  )
                                : [...current, "help wanted"],
                            )
                          }
                        />{" "}
                        仅看 help wanted
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={recentOnly}
                          onChange={() => setRecentOnly((value) => !value)}
                        />{" "}
                        近 30 天有更新
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setLabelFilters([]);
                          setRecentOnly(false);
                        }}
                      >
                        清除额外筛选
                      </button>
                    </div>
                  )}
                </div>
                <button
                  className="button-search"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Search size={16} />
                  )}
                  搜索
                </button>
              </form>

              <div className="feed-layout">
                <div className="issue-feed">
                  {error && (
                    <div className="error-card">
                      <div className="error-icon">
                        <CircleHelp size={18} />
                      </div>
                      <div>
                        <b>暂时无法获取 GitHub 数据</b>
                        <p>{error}</p>
                        <button onClick={fetchIssues}>重试连接</button>
                      </div>
                    </div>
                  )}
                  {loading && issues.length === 0 && (
                    <div className="loading-card">
                      <LoaderCircle className="spin" />
                      <b>正在扫描公开 Issue</b>
                      <span>连接 GitHub Search API 并评估任务信号…</span>
                    </div>
                  )}
                  {!loading && !error && displayIssues.length === 0 && (
                    <div className="loading-card">
                      <Search />
                      <b>
                        {issues.length
                          ? "没有任务符合当前筛选条件"
                          : "没有找到符合条件的任务"}
                      </b>
                      <span>
                        {issues.length
                          ? "清除额外筛选或调整关键词。"
                          : "尝试换一个关键词或编程语言。"}
                      </span>
                    </div>
                  )}
                  {displayIssues.map((issue, index) => (
                    <IssueCard
                      key={issue.id}
                      issue={issue}
                      active={selected?.id === issue.id}
                      onClick={() => setSelected(issue)}
                      index={index}
                    />
                  ))}
                  {!loading && displayIssues.length > 0 && (
                    <div className="feed-footer">
                      <span>
                        显示 {displayIssues.length} 条 · 来源 GitHub Search API
                      </span>
                      <button onClick={fetchIssues}>
                        重新扫描 <ArrowUpRight size={13} />
                      </button>
                    </div>
                  )}
                </div>
                <aside className="detail-panel">
                  {selected ? (
                    <>
                      <div className="detail-topline">
                        <span className="open-status">
                          <span /> OPEN ISSUE
                        </span>
                        <a href={selected.url} target="_blank" rel="noreferrer">
                          查看原始 Issue <ExternalLink size={13} />
                        </a>
                      </div>
                      <div className="detail-repo">
                        <div className="repo-avatar">
                          <Github size={18} />
                        </div>
                        <div>
                          <b>{selected.repo}</b>
                          <small>开源社区项目</small>
                        </div>
                        <button
                          title="打开仓库"
                          onClick={() =>
                            window.open(
                              selected.repoUrl,
                              "_blank",
                              "noopener,noreferrer",
                            )
                          }
                        >
                          <ExternalLink size={14} />
                        </button>
                      </div>
                      <div className="detail-title">
                        <span>#{selected.number}</span>
                        <h3>{selected.title}</h3>
                      </div>
                      <div className="detail-labels">
                        {selected.labels.slice(0, 4).map((label) => (
                          <span
                            key={label}
                            className={
                              label.toLowerCase().includes("good first")
                                ? "label-green"
                                : ""
                            }
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                      <div className="detail-meta">
                        <div>
                          <small>创建者</small>
                          <b>
                            <span className="author-dot">
                              {selected.author.slice(0, 1).toUpperCase()}
                            </span>
                            {selected.author}
                          </b>
                        </div>
                        <div>
                          <small>最近更新</small>
                          <b>{timeAgo(selected.updatedAt)}</b>
                        </div>
                        <div>
                          <small>讨论</small>
                          <b>{selected.comments} 条评论</b>
                        </div>
                      </div>
                      <div className="detail-description">
                        <div className="detail-subhead">
                          <span>ISSUE 摘要</span>
                          <span>公开内容</span>
                        </div>
                        <p>
                          {selected.body
                            ? selected.body
                                .slice(0, 340)
                                .replace(/[#>*`]/g, "")
                                .trim()
                            : "该 Issue 暂无详细描述。打开原始页面查看最新信息，并在开始前向维护者确认预期。"}
                          {selected.body.length > 340 ? "…" : ""}
                        </p>
                      </div>
                      <div className="fit-box">
                        <div className="fit-head">
                          <div>
                            <Sparkles size={15} />
                            <b>可行动性信号</b>
                          </div>
                          <span>规则评分</span>
                        </div>
                        <div className="score-row">
                          <strong>{selected.score}</strong>
                          <span>/100</span>
                          <div className="score-track">
                            <i style={{ width: `${selected.score}%` }} />
                          </div>
                          <span
                            className={`score-word ${selected.score >= 70 ? "good" : ""}`}
                          >
                            {selected.score >= 70 ? "优先了解" : "可进一步评估"}
                          </span>
                        </div>
                        <ul>
                          {selected.reasons.slice(0, 3).map((reason) => (
                            <li key={reason}>
                              <Check size={13} />
                              {reason}
                            </li>
                          ))}
                        </ul>
                        <div className="fit-disclaimer">
                          评分用于排序，不代表维护者已确认任务仍可认领。
                        </div>
                      </div>
                      <button
                        className="plan-cta"
                        onClick={() => {
                          setGoal(
                            `针对“${selected.title}”完成一个最小、可验证的改进`,
                          );
                          setShowCreate(true);
                        }}
                      >
                        <Sparkles size={16} /> 生成贡献计划{" "}
                        <ArrowUpRight size={15} />
                      </button>
                      <div className="safe-note">
                        <ShieldCheck size={14} /> 只生成计划，不会修改代码或创建
                        PR
                      </div>
                    </>
                  ) : (
                    <div className="empty-detail">
                      <FileCode2 size={24} />
                      <b>选择一个任务</b>
                      <span>查看任务活跃度与公开证据</span>
                    </div>
                  )}
                </aside>
              </div>
            </section>
          </>
        ) : (
          <PlansView
            agent={tab === "agent"}
            onAgent={() => setTab("agent")}
            onUpdate={(updated) => {
              setPlans((current) =>
                current.map((p) => (p.id === updated.id ? updated : p)),
              );
              setActivePlan((current) =>
                current?.id === updated.id ? updated : current,
              );
            }}
            plans={plans}
            activePlan={activePlan}
            onSelect={setActivePlan}
            onToggle={(plan, index) => void toggleStep(plan, index)}
            onDiscover={() => setTab("discover")}
          />
        )}
        <footer className="app-footer">
          <span>
            OpenContrib Scout <i>·</i> 开源贡献工作台
          </span>
          <span>
            透明推荐 <i>·</i> Human-in-the-loop <i>·</i> Local-first
          </span>
          <a
            href="https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests"
            target="_blank"
            rel="noreferrer"
          >
            数据 API 文档 <ExternalLink size={12} />
          </a>
        </footer>
      </main>

      {showCreate && selected && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowCreate(false);
          }}
        >
          <section className="create-modal">
            <div className="modal-header">
              <div>
                <span className="section-kicker">CONTRIBUTION BRIEF</span>
                <h2>生成贡献计划</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setShowCreate(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-issue">
              <span>#{selected.number}</span>
              <b>{selected.title}</b>
              <small>{selected.repo}</small>
            </div>
            <label>
              你熟悉的技术栈
              <input
                value={skill}
                onChange={(event) => setSkill(event.target.value)}
                placeholder="例如 TypeScript / React"
                maxLength={80}
              />
            </label>
            <label>
              你希望完成什么
              <textarea
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                placeholder="描述你想做的贡献"
                rows={3}
                maxLength={500}
              />
            </label>
            <div className="modal-info">
              <ShieldCheck size={15} />
              <span>
                只读 Agent 将重新核验 Issue、仓库状态、贡献指南、相关开放 PR
                和可能相关文件，再保存带工具轨迹的计划。不会写入代码或发起 PR。
              </span>
            </div>
            <div className="modal-actions">
              <button
                className="button-quiet"
                onClick={() => setShowCreate(false)}
              >
                取消
              </button>
              <button
                className="button-search"
                onClick={() => void createContributionPlan()}
                disabled={creating}
              >
                {creating ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Sparkles size={15} />
                )}
                {creating ? "Agent 正在检查仓库…" : "运行侦察并保存计划"}
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast">
          <Check size={15} />
          {toast}
          <button onClick={() => setToast("")}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function PlansView({
  agent,
  onAgent,
  onUpdate,
  plans,
  activePlan,
  onSelect,
  onToggle,
  onDiscover,
}: {
  plans: ContributionPlan[];
  agent: boolean;
  onAgent: () => void;
  onUpdate: (plan: ContributionPlan) => void;
  activePlan: ContributionPlan | null;
  onSelect: (plan: ContributionPlan) => void;
  onToggle: (plan: ContributionPlan, index: number) => void;
  onDiscover: () => void;
}) {
  return (
    <section className="plans-page">
      <div className="section-kicker">
        {agent ? "REPOSITORY AGENT" : "YOUR WORKSPACE"} <span>·</span>{" "}
        持久保存于本机
      </div>
      <div className="plans-title-row">
        <div>
          <h1>{agent ? "仓库问答" : "贡献计划"}</h1>
          <p>
            {agent
              ? "选择一条贡献计划，检索 Issue、相关 PR 标题和仓库文件。"
              : "拆解任务、核对证据、记录进度。每一步由你确认。"}
          </p>
        </div>
        <button className="button-outline" onClick={onDiscover}>
          <Search size={15} /> 发现新任务
        </button>
      </div>
      {agent && <Replay />}
      {plans.length === 0 ? (
        <div className="plans-empty">
          <div className="empty-orbit">
            <GitPullRequest size={26} />
          </div>
          <h3>从一个值得解决的问题开始</h3>
          <p>
            探索公开
            Issue，选择一个与你的技能匹配的任务，生成有证据支持的贡献计划。
          </p>
          <button className="button-search" onClick={onDiscover}>
            <Sparkles size={15} /> 探索开源任务 <ArrowUpRight size={14} />
          </button>
        </div>
      ) : (
        <div className="plans-layout">
          <div className="plan-list">
            {plans.map((plan) => (
              <button
                key={plan.id}
                className={`plan-list-item ${activePlan?.id === plan.id ? "active" : ""}`}
                onClick={() => onSelect(plan)}
              >
                <span className="plan-list-mark">
                  <GitPullRequest size={16} />
                </span>
                <span className="plan-list-copy">
                  <b>{plan.issue.title}</b>
                  <small>
                    {plan.issue.repo} · #{plan.issue.number}
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
          {activePlan &&
            (agent ? (
              <AgentPanel
                key={activePlan.id}
                plan={activePlan}
                onUpdate={onUpdate}
              />
            ) : (
              <PlanDetail
                onAgent={onAgent}
                plan={activePlan}
                onToggle={(index) => onToggle(activePlan, index)}
              />
            ))}
        </div>
      )}
    </section>
  );
}

function PlanDetail({
  onAgent,
  plan,
  onToggle,
}: {
  plan: ContributionPlan;
  onAgent: () => void;
  onToggle: (index: number) => void;
}) {
  return (
    <div className="plan-workspace">
      <div className="plan-workspace-head">
        <div>
          <span className="plan-status">
            <span /> 计划进行中
          </span>
          <h2>{plan.issue.title}</h2>
          <a href={plan.issue.url} target="_blank" rel="noreferrer">
            {plan.issue.repo} #{plan.issue.number} <ExternalLink size={13} />
          </a>
        </div>
        <a
          className="button-quiet"
          href={plan.issue.url}
          target="_blank"
          rel="noreferrer"
        >
          打开原始 Issue <ArrowUpRight size={14} />
        </a>
      </div>
      <div className="plan-summary">
        <div className="summary-icon">
          <Bot size={18} />
        </div>
        <div>
          <b>贡献准备摘要</b>
          <p>{plan.summary}</p>
        </div>
      </div>
      <button className="button-search" onClick={onAgent}>
        <Bot size={15} /> 向仓库提问
      </button>
      {plan.research && <ResearchPanel research={plan.research} />}
      {plan.warnings.length > 0 && (
        <div className="warning-box">
          <CircleHelp size={16} />
          <div>
            <b>开始前请核验</b>
            {plan.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        </div>
      )}
      <div className="plan-section-title">
        <h3>执行清单</h3>
        <span>
          {plan.steps.filter((step) => step.status === "done").length} /{" "}
          {plan.steps.length} 已完成
        </span>
      </div>
      <div className="steps-list">
        {plan.steps.map((step, index) => (
          <button
            key={step.title}
            className={`step-row ${step.status === "done" ? "step-done" : ""}`}
            onClick={() => onToggle(index)}
          >
            <span className="step-check">
              {step.status === "done" ? <Check size={14} /> : index + 1}
            </span>
            <span>
              <b>{step.title}</b>
              <small>{step.detail}</small>
            </span>
            <span className="step-toggle">
              {step.status === "done" ? "已完成" : "标记完成"}
            </span>
          </button>
        ))}
      </div>
      <div className="plan-section-title evidence-title">
        <h3>证据来源</h3>
        <span>基于公开信息</span>
      </div>
      <div className="evidence-grid">
        {plan.evidence.map((item, index) => (
          <a
            key={`${item.label}-${index}`}
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="evidence-card"
          >
            <span>{item.label}</span>
            <b>{item.value}</b>
            <ExternalLink size={13} />
          </a>
        ))}
      </div>
      <div className="plan-boundary">
        <ShieldCheck size={15} />
        <span>
          OpenContrib Scout 不会代替你提交代码或
          PR。请遵守项目贡献指南，并在公开讨论中尊重维护者。
        </span>
      </div>
    </div>
  );
}

function ResearchPanel({
  research,
}: {
  research: NonNullable<ContributionPlan["research"]>;
}) {
  const completedTools = research.trace.filter(
    (event) => event.type !== "tool.started",
  );
  return (
    <details className="research-panel" open>
      <summary>
        <span className="research-mark">
          <Bot size={16} />
        </span>
        <span className="research-heading">
          <b>只读仓库侦察 Agent</b>
          <small>{completedTools.length} 次工具调用 · 已保存证据</small>
        </span>
        <span className="research-summary-status">
          {research.issueState ?? "状态未知"} ·{" "}
          {research.relatedPullRequests.length} 个可能相关 PR
        </span>
      </summary>
      <div className="research-facts">
        <div>
          <span>ISSUE 状态</span>
          <b>{research.issueState ?? "未知"}</b>
        </div>
        <div>
          <span>仓库归档</span>
          <b>
            {research.repositoryArchived === null
              ? "未知"
              : research.repositoryArchived
                ? "是"
                : "否"}
          </b>
        </div>
        <div>
          <span>贡献指南</span>
          <b>{research.contributionGuide?.path ?? "未找到常见文件"}</b>
        </div>
        <div>
          <span>默认分支</span>
          <b>{research.defaultBranch ?? "未知"}</b>
        </div>
      </div>
      <div className="trace-title">
        <span>TOOL TRACE</span>
        <span>{new Date(research.refreshedAt).toLocaleString("zh-CN")}</span>
      </div>
      <div className="trace-list">
        {completedTools.map((event) => (
          <div
            className={`trace-row ${event.type === "tool.failed" ? "trace-failed" : ""}`}
            key={`${event.id}-${event.type}`}
          >
            <span className="trace-check">
              {event.type === "tool.failed" ? (
                <CircleHelp size={12} />
              ) : (
                <Check size={12} />
              )}
            </span>
            <span>
              <b>{event.tool}</b>
              <small>{event.summary}</small>
            </span>
            <span className="trace-result">
              {event.type === "tool.failed" ? "失败" : "完成"}
            </span>
          </div>
        ))}
      </div>
      {research.contributionGuide?.excerpt && (
        <div className="guide-excerpt">
          <div>
            <b>贡献指南摘录</b>
            <a
              href={research.contributionGuide.url}
              target="_blank"
              rel="noreferrer"
            >
              打开完整指南 <ExternalLink size={12} />
            </a>
          </div>
          <pre>{research.contributionGuide.excerpt}</pre>
        </div>
      )}
      {research.relatedPullRequests.length > 0 && (
        <div className="related-prs">
          <b>可能相关的开放 PR</b>
          {research.relatedPullRequests.map((pull) => (
            <a
              href={pull.url}
              key={pull.number}
              target="_blank"
              rel="noreferrer"
            >
              #{pull.number} {pull.title}
              <ExternalLink size={12} />
            </a>
          ))}
        </div>
      )}
    </details>
  );
}

function IssueCard({
  issue,
  active,
  onClick,
  index,
}: {
  issue: Issue;
  active: boolean;
  onClick: () => void;
  index: number;
}) {
  return (
    <button
      className={`issue-card ${active ? "issue-active" : ""}`}
      onClick={onClick}
      style={{ animationDelay: `${index * 45}ms` }}
    >
      <div className="issue-card-top">
        <span className="issue-repo">
          <span className="repo-dot">
            <Github size={12} />
          </span>
          {issue.repo}
        </span>
        <span className="issue-age">
          <span /> {timeAgo(issue.updatedAt)}
        </span>
      </div>
      <h3>{issue.title}</h3>
      <div className="issue-card-bottom">
        <div className="issue-tags">
          <span className="issue-number">#{issue.number}</span>
          {issue.labels.slice(0, 2).map((label) => (
            <span
              key={label}
              className={
                label.toLowerCase().includes("good first")
                  ? "tag-green"
                  : "tag-gray"
              }
            >
              {label}
            </span>
          ))}
        </div>
        <div className="issue-card-score">
          <span className="score-icon">
            <Sparkles size={12} />
          </span>
          <b>{issue.score}</b>
          <span>信号</span>
        </div>
      </div>
      <div className="issue-card-hover">
        <span>查看任务详情</span>
        <ArrowUpRight size={14} />
      </div>
    </button>
  );
}

function timeAgo(value: string) {
  const days = Math.floor((Date.now() - Date.parse(value)) / 86_400_000);
  if (days <= 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 30) return `${days} 天前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${Math.floor(days / 365)} 年前`;
}

export default App;
