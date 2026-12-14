# OpenContrib Scout · 开源贡献助手

**简体中文** · [English](README.md) · [中文使用指南](docs/workflows.zh-CN.md) · [历史评测数据](docs/express-replay.json)

想给陌生的开源项目提交第一个 PR，先回答三个问题。**这项任务还缺人吗？从哪个文件开始读？怎样验证改动？** Scout 把 GitHub 上的任务、相关讨论、代码片段和测试线索放在一份贡献计划里，方便你逐项核实。

![项目全貌。筛选任务、排查重复、查找代码证据，最后由贡献者审核方案。](docs/maps/overview-zh.svg)

## 技术栈

基础模式支持关键词检索，[贡献计划](server/store.ts)默认保存在本地 `.data/plans.json`，无需启动模型或数据库服务。启用 Ollama 后可使用混合检索和生成式问答，也可以将生成请求发给兼容 OpenAI 的接口。

| 模块 | 技术选型 | 如何使用 |
| --- | --- | --- |
| 前端与接口 | React 18、TypeScript、Vite、Node.js、Express 5、Zod | [服务端](server/index.ts)校验请求并读取 GitHub 数据，[问答面板](src/ui/AgentPanel.tsx)展示引用行号、工具耗时和历史记录。 |
| 代码索引 | Git、TypeScript 编译器 API | 通过[抽象语法树](server/rag/symbols.ts)定位 JS 和 TS 中的声明。[索引器](server/rag/repository.ts)记录调用位置，并按 Git blob ID 复用未变更文件的索引。 |
| Code RAG | BM25、可选的 MiniLM 向量、倒数排名融合（RRF） | [检索器](server/rag/retrieve.ts)合并关键词与语义检索的排名，最多选取三个片段交给模型。 |
| Agent 决策 | Ollama、Qwen3、OpenAI 兼容接口 | [决策循环](server/rag/agent.ts)最多允许一次补查，对照原文校验引文，并保存检查点供失败后重试。 |
| 存储与缓存 | 本地 JSON 或 PostgreSQL + pgvector，可选 Redis | [数据库适配器](server/rag/storage.ts)保存计划并计算候选向量的余弦相似度。Redis 缓存已生成的向量。 |
| 工具接入 | MCP TypeScript SDK、标准输入输出（stdio） | [MCP 服务](server/mcp.ts)向客户端提供搜索文件、查找引用、按行读取源码三个只读工具。 |
| 测试与评测 | Vitest、Playwright、GitHub Actions | [Agent 测试](server/rag/agent.test.ts)覆盖重试与补查上限，[浏览器测试](e2e/workflow.spec.ts)验证刷新后能否恢复历史，[PR 回放](server/replay.ts)用 Recall@5 和 MRR@5 衡量文件定位效果。 |

## 第一次使用

准备 Git、Node.js 24 和 npm。在终端运行以下命令。

```bash
git clone https://github.com/z-y-m-123/open-contrib-scout.git
cd open-contrib-scout
npm ci
npm run dev
```

打开终端里 Vite 显示的地址，通常是 [http://127.0.0.1:5173](http://127.0.0.1:5173)。后端默认使用 `8791` 端口。

| 你想做什么 | 从哪里开始 | 需要准备什么 |
| --- | --- | --- |
| 看懂项目 | 打开「项目图解」，切换主题并点选分支 | 无需模型或账户 |
| 查看评测 | 打开「仓库问答 → Express · 历史 PR 回放」 | 内置八条记录，可直接查看 |
| 寻找任务 | 到「发现任务」筛选语言和仓库，选中 Issue，运行侦察并保存计划 | 能访问 GitHub API |
| 核对源码 | 在贡献计划里点「向仓库提问」，关闭本机模型即可仅用关键词 | 可选[本地索引](docs/workflows.zh-CN.md#代码索引) |
| 生成带引用的回答 | 启动 [Ollama](https://ollama.com/)，安装下方两个模型，再开启本机模型 | 本机向量模型和生成模型 |

```bash
ollama pull all-minilm:22m
ollama pull qwen3:0.6b
```

<details>
<summary>查看任务发现、贡献计划和手机界面</summary>

![在发现页按语言、仓库星标和标签筛选 Issue](docs/desktop-preview.png)
![贡献计划列出工具记录、贡献指南与相关 PR](docs/research-preview.png)
<img src="docs/mobile-preview.png" width="340" alt="移动端的任务列表和详情" />

</details>

## 代码检索如何找到答案

以 [floor/material #1410](https://github.com/floor/material/issues/1410) 为例。它提到导航栏的两个无障碍标签。问「`expandLabel` 和 `collapseLabel` 的默认值是什么？」时，[PR #1706](https://github.com/floor/material/pull/1706) 的标题能证明有人关注这两个字段，但默认值要到[配置文件](https://github.com/floor/material/blob/main/src/components/navigation-rail/config.ts)里核实。记录这次演示时，两个值分别是 `Expand navigation` 和 `Collapse navigation`。

![代码检索。Git 快照和语法树提供文件与符号，关键词和向量召回候选，按名次融合后选择上下文。](docs/maps/retrieval-zh.svg)

**检索增强生成（RAG）** 先找证据，再让模型依据证据回答。Scout 会根据问题选择资料范围。询问重复工作时只查计划里保存的相关 PR 标题。询问具体代码时，可以读取仓库文件和匹配的本地索引。

- **抽象语法树（AST）** 帮助区分函数声明与调用。例如搜索 `createBaseConfig` 的定义时，声明片段会获得更高权重。
- **BM25** 按关键词出现情况评分，适合精确函数名。**向量检索** 根据文本语义寻找相关片段，适合换一种说法提问。
- **倒数排名融合（RRF）** 合并两路候选的名次，配合来源和符号规则排序，最多选三个片段交给模型。

<details>
<summary>查看真实问答、引用原文、相似度和工具耗时</summary>

![导航标签默认值的回答与 config.ts 证据](docs/rag-preview.png)

</details>

## Agent 如何决定下一步

开启模型后，Scout 先检索仓库证据。找到相关片段时，系统会在每次调用模型前保存检查点。模型可以回答（Answer）、补查一次（Search）或因证据不足停止回答（Abstain）。

![仓库问答流程。引文核验通过后展示回答与来源，未通过时仅展示原文。模型调用失败时保留检查点，可手动恢复。](docs/maps/decision-zh.svg)

图中的虚线表示手动恢复。调用失败后，选择相同模型并点击「从检查点恢复」，即可复用已找到的片段，重新请求生成。[查看决策思维导图](docs/maps/agent-zh.svg) · [查看运行逻辑](server/rag/agent.ts)

问「还有哪些相关 PR？」时，模型可以请求补充一次检索。问「项目年度预算是多少？」时，如果资料没有相关片段，系统会直接提示证据不足。模型引用的内容无法在对应片段中匹配时，页面会隐藏生成结果，保留检索原文供你检查。

**引文存在不等于结论正确。** 点击来源查看上下文，并注意计划里的 Issue 和 PR 是保存时的快照。认领任务前，请重新核对当前状态和维护者意见。

## 历史 PR 回放如何评分

![Express 回放。以标题和父提交作为输入，先预测文件，再对照真实差异。8 例的平均 Recall@5 为 75%，MRR@5 为 0.494。](docs/maps/replay-zh.svg)

从 Express 的八条历史合并记录中，六条在前五名里找到了相关文件。以 [#6996](https://github.com/expressjs/express/pull/6996) 为例，实际修改的两个文件排在第 2、3 位。该例找回了两个目标，Recall@5 为 2/2，首个命中的倒数排名为 1/2。

| 实验 | 样本与结果 | 可以回答的问题 |
| --- | --- | --- |
| [真实文件定位](docs/express-replay.json) | 8 个 Express PR，平均 Recall@5 为 75%，MRR@5 为 0.494 | 可能需要修改的文件排在多靠前？ |
| [合成文档检索](server/rag/evaluate.ts) | 12 个有答案问题中，两种方案都命中 11 个，MRR@3 均为 0.917。另有 4 个无答案问题均返回空结果 | 在这组固定资料中，向量检索有没有改善前三名？ |

历史回放采用合并标题，可能带有实现提示。两条漏检分别是 [#7366](https://github.com/expressjs/express/pull/7366) 和 [#7112](https://github.com/expressjs/express/pull/7112)。样本量有限，两项实验都没有测量自动修复成功率。[查看复现步骤](docs/workflows.zh-CN.md#复现评测)

<details>
<summary>展开查看一次漏检及对应源码</summary>

![历史 PR 回放展示预测列表和实际改动](docs/lab.png)

</details>

## 哪些数据会离开本机

![服务与数据。默认使用本地 JSON 和 Ollama，可选 PostgreSQL、pgvector、Redis 和外部聊天模型，MCP 与 Forge 提供工具连接。](docs/maps/services-zh.svg)

默认将计划和问答保存在本机。选择外部模型后，问题和检索片段会发给你配置的服务。请仅处理公开资料。网页和 MCP 服务对仓库只读，不会自动创建 PR。Forge 可以起草待审核的任务说明。独立的补丁测试命令需要你先审阅差异并确认。

## 继续阅读

| 关注点 | 入口 |
| --- | --- |
| 环境配置、索引、模型、MCP 和常见问题 | [中文使用指南](docs/workflows.zh-CN.md) |
| 任务评分与仓库调查 | [评分规则](server/scoring.ts) · [GitHub 读取工具](server/research.ts) |
| 文件定位和问答 | [索引](server/rag/repository.ts) · [混合检索](server/rag/retrieve.ts) · [决策循环](server/rag/agent.ts) |
| 服务端与前端 | [Express API](server/index.ts) · [React 问答界面](src/ui/AgentPanel.tsx) |
| 参与开发 | [贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md) · [MIT 许可证](LICENSE) |
