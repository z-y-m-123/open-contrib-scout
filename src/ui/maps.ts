// Each branch has a heading, two leaf labels and a worked explanation.
type Copy = [string, string, string, string];
interface Branch {
  file: string;
  zh: Copy;
  en: Copy;
}
export interface Topic {
  id: string;
  zh: [string, string, string];
  en: [string, string, string];
  branches: Branch[];
}
export const topics: Topic[] = [
  {
    id: "overview",
    zh: [
      "项目全貌",
      "开源贡献",
      "面对一个陌生仓库，先确认任务是否合适，再核对代码证据。",
    ],
    en: [
      "Overview",
      "OpenContrib Scout",
      "Check whether an issue is worth taking, then verify the evidence before proposing changes.",
    ],
    branches: [
      {
        file: "server/scoring.ts",
        zh: [
          "发现任务",
          "筛选语言和仓库",
          "比较活跃度与描述",
          "从「发现任务」选择一个未分配的 Issue。星标数负责筛选仓库，任务评分还会看更新时间、标签和描述。",
        ],
        en: [
          "Discover",
          "Filter repositories",
          "Compare issue signals",
          "Choose an unassigned issue in 发现任务. Stars filter repositories. Issue scores use recency, labels and description quality.",
        ],
      },
      {
        file: "server/research.ts",
        zh: [
          "排查重复",
          "核对贡献指南",
          "查找相关 PR",
          "创建计划时，Scout 会检查开放的 PR。标题相似只表示可能重叠，认领前要打开原文核实。",
        ],
        en: [
          "Investigate",
          "Read the guide",
          "Check open PRs",
          "Creating a plan checks open PRs. Similar titles flag possible overlap. Confirm scope with the maintainer.",
        ],
      },
      {
        file: "server/rag/agent.ts",
        zh: [
          "理解代码",
          "查找定义与调用",
          "对照源码行号",
          "在「仓库问答」输入具体符号，例如 createBaseConfig。展开命中片段，查看定义和对应的 GitHub 行号。",
        ],
        en: [
          "Inspect code",
          "Find symbol definitions",
          "Verify source lines",
          "Ask about a specific symbol such as createBaseConfig. Expand a hit to check its definition and lines on GitHub.",
        ],
      },
      {
        file: "server/forge.ts",
        zh: [
          "审核方案",
          "交给 Forge 起草",
          "人工审查补丁",
          "Forge 可以起草待审任务。若已有补丁，另用 review 命令预览差异并核准测试，网页不会自动提交。",
        ],
        en: [
          "Review",
          "Draft with Forge",
          "Inspect a patch",
          "Forge drafts a task for review. Use the separate review CLI for a supplied patch. The web app never submits changes.",
        ],
      },
    ],
  },
  {
    id: "retrieval",
    zh: [
      "代码检索",
      "Code RAG",
      "以「createBaseConfig 在哪里定义」为例，追踪哪些证据会进入模型。",
    ],
    en: [
      "Retrieval",
      "Code RAG",
      "Follow the evidence for a question such as “Where is createBaseConfig defined?”",
    ],
    branches: [
      {
        file: "server/rag/repository.ts",
        zh: [
          "仓库索引",
          "按 Git 快照读取",
          "复用未改动的文件",
          "对同一路径比较 Git Blob SHA。内容未变时复用解析结果，删除的文件不再进入新快照。",
        ],
        en: [
          "Index",
          "Read a Git snapshot",
          "Reuse unchanged files",
          "Compare Git blob hashes by path. Reuse parsed files when content matches and omit deleted files from the next snapshot.",
        ],
      },
      {
        file: "server/rag/symbols.ts",
        zh: [
          "代码结构",
          "用 AST 找声明",
          "提取可能的调用",
          "AST 是抽象语法树。它能区分声明和一般文本。调用关系按名称匹配，同名函数仍需人工辨别。",
        ],
        en: [
          "Parse",
          "Find AST declarations",
          "Collect possible calls",
          "An abstract syntax tree separates declarations from plain text. Callers match by name, so identical names can collide.",
        ],
      },
      {
        file: "server/rag/retrieve.ts",
        zh: [
          "两路召回",
          "BM25 匹配关键词",
          "向量比较语义",
          "精确的函数名适合关键词搜索。用自然语言描述行为时，可以开启向量检索。向量服务不可用时仍可搜索关键词。",
        ],
        en: [
          "Retrieve",
          "BM25 for exact terms",
          "Vectors for meaning",
          "Search identifiers with BM25. Embeddings can help with paraphrases. Keyword search remains available if embeddings fail.",
        ],
      },
      {
        file: "server/rag/retrieve.ts",
        zh: [
          "融合排序",
          "RRF 合并名次",
          "选出最多 3 个片段",
          "RRF 按候选在各榜单里的名次计分。定义类问题还会提高声明片段的权重，减少把调用处当作定义的情况。",
        ],
        en: [
          "Rank",
          "Fuse ranks with RRF",
          "Select up to 3 passages",
          "Reciprocal rank fusion rewards high positions across lists. Definition queries also give extra weight to declarations.",
        ],
      },
    ],
  },
  {
    id: "agent",
    zh: [
      "运行与恢复",
      "Agent 决策",
      "模型读过片段后可以回答、补查或停止。生成中断时还能继续。",
    ],
    en: [
      "Runtime",
      "Agent decisions",
      "After retrieval, the model can answer, search again or abstain. Interrupted generation can resume.",
    ],
    branches: [
      {
        file: "server/rag/agent.ts",
        zh: [
          "回答",
          "返回来源与原文",
          "不匹配就隐藏结论",
          "模型必须给出片段编号和引文。服务器核对原文及部分关键值。即使引文存在，也要判断它能否支撑结论。",
        ],
        en: [
          "Answer",
          "Cite a source and span",
          "Hide invalid answers",
          "The server checks the selected passage, quoted text and some values. A matching quotation alone cannot establish the claim.",
        ],
      },
      {
        file: "server/rag/ollama.ts",
        zh: [
          "补充检索",
          "追加搜索词",
          "最多再查一次",
          "模型可以提出补充关键词。系统将其与原问题合并，在同一任务里再检索一次，限制重复调用。",
        ],
        en: [
          "Search again",
          "Add search terms",
          "Allow one retry",
          "Extra terms from the model are appended to the original question. The loop permits one more retrieval.",
        ],
      },
      {
        file: "server/rag/agent.ts",
        zh: [
          "停止回答",
          "没有可用片段",
          "模型判断证据不足",
          "例如问仓库的年度预算，而资料只包含代码。没有命中时直接停止。模型也可以选择不作答。",
        ],
        en: [
          "Abstain",
          "No matching passages",
          "Insufficient evidence",
          "A code repository may have no evidence about an annual budget. Empty results stop the run. The model can also decline to answer.",
        ],
      },
      {
        file: "server/index.ts",
        zh: [
          "恢复生成",
          "生成前保存检查点",
          "复用命中与查询",
          "模型请求失败后，选回相同模型，点击「从检查点恢复」。系统会重新发起生成请求，外部服务可能再次计费。",
        ],
        en: [
          "Resume",
          "Save a checkpoint",
          "Reuse retrieved hits",
          "After a failed call, select the same model and choose 从检查点恢复. A new generation request may incur another charge.",
        ],
      },
    ],
  },
  {
    id: "replay",
    zh: [
      "历史评测",
      "Express 回放",
      "检索器能把真正修改的文件排到前五名吗？用 8 个历史 PR 检查。",
    ],
    en: [
      "Evaluation",
      "Express replay",
      "Can the retriever place changed files in its top five? Inspect eight historical pull requests.",
    ],
    branches: [
      {
        file: "server/replay.ts",
        zh: [
          "输入",
          "去掉标题中的编号",
          "只读改动前的代码",
          "取合并提交的标题作为查询，用其第一父提交建立索引。标题可能含有实现提示，因此这个任务比仅给 Issue 更容易。",
        ],
        en: [
          "Inputs",
          "Strip the PR number",
          "Index the parent tree",
          "Use the squash title as the query. The title can reveal implementation hints. The index uses the first parent commit.",
        ],
      },
      {
        file: "docs/express-replay.json",
        zh: [
          "对照",
          "预测前 5 个文件",
          "再查看真实差异",
          "例如 #6996 修改了两个测试文件。它们排在第 2 和第 3，两个目标均在前五名。",
        ],
        en: [
          "Compare",
          "Predict five files",
          "Then inspect the diff",
          "PR #6996 changed two test files. They ranked second and third, so the top five recovered both targets.",
        ],
      },
      {
        file: "server/replay.ts",
        zh: [
          "评分",
          "Recall@5 为 75%",
          "MRR@5 为 0.494",
          "每例分别算找回的目标文件比例和首个正确名次的倒数，再对 8 例取平均。#6996 的两项得分为 1 和 0.5。",
        ],
        en: [
          "Score",
          "Recall@5 of 75%",
          "MRR@5 of 0.494",
          "Average target coverage and reciprocal first-hit rank across the eight cases. PR #6996 contributes 1 and 0.5 respectively.",
        ],
      },
      {
        file: "docs/express-replay.json",
        zh: [
          "漏检",
          "第 7366 号 PR",
          "第 7112 号 PR",
          "两例的目标文件都没有进入前五。回放衡量文件定位，不能用它推断回答准确率或修复成功率。",
        ],
        en: [
          "Misses",
          "PR #7366",
          "PR #7112",
          "Neither case had a relevant file in the top five. This benchmark measures file location only. It cannot predict repair success.",
        ],
      },
    ],
  },
  {
    id: "services",
    zh: ["服务与数据", "数据去向", "哪些内容留在电脑上，哪些会交给其他服务？"],
    en: [
      "Services",
      "Data flow",
      "See what stays on your machine and what can leave it.",
    ],
    branches: [
      {
        file: "server/store.ts",
        zh: [
          "本机记录",
          "JSON 保存计划",
          "保留最近 8 次问答",
          "默认保存在 .data/plans.json。记录包括问题、命中片段、回答和工具耗时，只应使用可公开的数据。",
        ],
        en: [
          "Local storage",
          "Plans in JSON",
          "Last 8 runs per plan",
          "The default .data/plans.json holds questions, passages, answers and timings. Use public data only.",
        ],
      },
      {
        file: "server/rag/storage.ts",
        zh: [
          "可选数据库",
          "PostgreSQL 与向量",
          "Redis 缓存 1 小时",
          "切换数据库不会自动迁移本机计划。pgvector 在候选片段中计算余弦相似度，Redis 复用向量。",
        ],
        en: [
          "Database",
          "Postgres and pgvector",
          "Redis cache for 1 hour",
          "Database mode starts a separate store. pgvector computes cosine similarity over candidates. Redis can reuse embeddings.",
        ],
      },
      {
        file: "server/rag/ollama.ts",
        zh: [
          "模型服务",
          "默认本机 Ollama",
          "外部模型需主动选择",
          "选择外部兼容服务后，问题和最多三个片段会发往该服务。向量仍在本机生成。",
        ],
        en: [
          "Models",
          "Ollama by default",
          "Opt-in external chat",
          "Choosing an external chat endpoint sends the question and up to three passages to it. Embeddings stay local.",
        ],
      },
      {
        file: "server/mcp.ts",
        zh: [
          "只读工具",
          "MCP 查询索引",
          "Forge 起草任务",
          "MCP 客户端可读取索引里的公开代码。点击 Forge 按钮会发送任务、回答和证据链接，批准标记始终为关闭。",
        ],
        en: [
          "Integrations",
          "MCP reads the index",
          "Forge receives context",
          "MCP clients can read indexed public code. The Forge button shares the task, answer and evidence links with approval disabled.",
        ],
      },
    ],
  },
];
