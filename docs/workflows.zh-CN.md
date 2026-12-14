# OpenContrib Scout 使用指南

[中文首页](../README.zh-CN.md) · [English guide](workflows.md) · [配置示例](../.env.example)

## 从一个任务开始

在项目根目录用 Node.js 24 执行 `npm ci` 和 `npm run dev`。打开终端显示的网页，在地址末尾加 `/#guide` 可以直达图解。点「项目图解」里的任一分支，会看到使用示例和实现文件链接。窄屏设备上分支以列表显示。

1. 在「发现任务」中选择语言或输入关键词。查看更新时间、描述和已有讨论，选一个范围明确的 Issue。
2. 填写熟悉的技术栈和目标，点击「运行侦察并保存计划」。查看贡献指南、相关 PR 和警告。GitHub 读取失败时，仍可保存基础计划。
3. 点击「向仓库提问」。没有模型时，关闭「本机 Ollama」试试 `npm test` 等关键词。开启模型后，可以问「提交前要运行哪些检查？」。
4. 展开返回片段，点击 GitHub 链接核对原文。分支链接会随代码变化，本地索引的链接则指向固定提交。

## 代码索引

以下命令只需在首次准备 Express 时克隆仓库。已有完整克隆时，把路径换成已有目录即可。

```bash
git clone --no-checkout https://github.com/expressjs/express.git .data/express
npm run index:code -- expressjs/express .data/express
```

打开「仓库问答 → 代码索引 · 文件与调用关系」，输入 `expressjs/express` 和 `render`，点击「查找定义与调用」。结果包含提交版本、候选文件、定义和可能的调用位置。点击行号核实同名调用是否属于你关注的函数。

| 输出字段 | 读法 |
| --- | --- |
| commit | 本次索引的 Git 提交，默认取 HEAD，也可在索引命令末尾指定提交 |
| indexed | 本次快照包含的文件总数 |
| reused | 相比上次快照，路径和文件内容哈希均未变、可复用的文件数 |
| skipped | 因单文件大小、总容量或文件数限制跳过的数量 |

索引器读取已提交的 JS、TS 及相关扩展文件，排除部分生成目录及压缩文件。上限为单文件 200,000 字节、总计 12,000,000 字节和 1,500 个文件。再次执行索引命令后，已删除的路径会从新快照消失。问答可额外选择同一仓库索引中的最多四个文件。索引保存在 `.data/index/`，包含源码正文，只索引可以公开的仓库。

## 复现评测

```bash
npm run eval:pr -- .data/express
npm run eval:rag
npm run eval:rag -- --hybrid
```

第一条命令需要本地 Git 历史包含这八个合并提交和各自的父提交。第二条只依赖内置样本。第三条还需本机 Ollama 和向量模型。

![回放按输入、预测、计分和漏检拆解](maps/replay-zh.svg)

打开[逐例记录](express-replay.json)即可比对。每行的 `base` 是检索时的版本，`commit` 是改动后的版本，`predicted` 列出前五名，`expected` 是实际变更的 JS 文件。程序先排序再读差异。运行命令会把新结果打印到终端，网页展示仓库附带的固定报告。

- **Recall@5** 对每条任务计算前五名中找回的目标文件数除以目标文件总数，再求平均。
- **MRR@5** 对每条任务取第一个正确结果的名次倒数。没有命中记 0，再对所有任务求平均。
- **如何读漏检** 可以先看 #7366。实际修改的是 `lib/request.js` 和 `test/req.fresh.js`，两个都没有排进前五。此时应先排查文件排序，生成模型还没有参与这个实验。

## 模型与恢复

在本机安装 [Ollama](https://ollama.com/)，执行 `ollama pull all-minilm:22m` 和 `ollama pull qwen3:0.6b`。如需调整服务，在项目根目录按 `.env.example` 创建 `.env`，修改后重启后端。不要把密钥提交到仓库。

| 变量 | 用途 |
| --- | --- |
| GITHUB_TOKEN | 可选。访问公开仓库的只读令牌，可提高 GitHub API 配额 |
| SCOUT_EMBED / SCOUT_MODEL | 本机向量模型和生成模型名称 |
| SCOUT_CHAT_URL / SCOUT_CHAT_MODEL | 可选。兼容 Chat Completions 的服务根地址和部署名称。保留版本路径，例如 `/v1`，不要重复添加 `/chat/completions` |
| SCOUT_CHAT_KEY | 外部服务需要时填写，保留在服务端 |

选用外部模型时，问题和最多三个检索片段会发往该服务。兼容服务需支持 JSON 对象输出。向量仍由本机生成。

生成请求前保存检查点。模型请求失败或服务重启后，选回相同模型并点击「从检查点恢复」。系统复用已保存的命中结果并重新请求生成，外部服务可能另行收费。一个计划只保留一个检查点，新问题会覆盖它。请使用单个 API 进程。

「历史记录」保留每个计划最近八次问答。耗时按工具分列，Token 仅统计生成接口报告的输入和输出，未覆盖向量生成。引文匹配失败时以页面展示的原文为准。

## 可选数据库

默认使用 `.data/plans.json`。要试用 Docker Compose，在 `.env` 中设置独立的、可安全放在 URL 中的 `SCOUT_DB_PASSWORD`，运行 `docker compose up -d`。设置下列变量，把示例中的 `YOUR_PASSWORD` 替换成同一密码，然后重启 API。

```dotenv
SCOUT_DATABASE_URL=postgresql://scout:YOUR_PASSWORD@127.0.0.1:55432/scout
SCOUT_REDIS_URL=redis://127.0.0.1:56379
```

PostgreSQL 保存计划、检查点和向量。pgvector 对候选片段执行精确余弦相似度查询。Redis 可选，向量缓存一小时。切换后使用独立存储，原 JSON 计划仍保留。移除上述连接配置并重启 API 可切回 JSON。使用 `docker compose stop` 停止容器。

## MCP 与 Forge

MCP 让其他开发工具复用同一份本地代码索引。在支持 stdio 的客户端里，将工作目录设为 Scout 项目根目录，命令设为 `node`，参数依次为 `--import`、`tsx`、`server/mcp.ts`。所有工具都需要 `repo`，例如 `expressjs/express`。

| 工具 | 附加参数 | 返回结果 |
| --- | --- | --- |
| search_files | query | 最多十个候选路径和分数 |
| find_references | symbol | 最多一百条定义与可能的调用 |
| read_lines | path、start | 从指定行起最多五十行、五千字符 |

本机启动 [Forge](https://github.com/z-y-m-123/forge-agent-harness) API 和 Ollama，默认端口分别为 `8787` 和 `11434`。在已有问答下方点击「发送到本机 Forge」，Scout 会传递任务、问题、回答和证据链接。Forge 返回待审草稿，批准标记保持关闭。

补丁测试是独立操作。对可信项目中基于 HEAD 准备的补丁，先运行 `npm run review -- /path/to/repo /path/to/change.patch` 预览差异。确认后，将输出的摘要追加到同一命令末尾。摘要绑定 HEAD 和补丁内容。命令使用临时 Git 索引，保留原工作区和暂存区。

测试仅支持无需安装第三方依赖的 Node.js 项目。容器禁用网络、不挂载宿主目录、根文件系统只读，限制为 1 核、512 MB 内存、96 MB 临时空间、64 个进程和 60 秒。只测试可信代码。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 5173 打不开 | 查看开发终端显示的端口。也可访问 [默认后端健康检查](http://127.0.0.1:8791/api/health) 确认 API 是否在运行 |
| 能看评测但找不到 Express 索引 | 评测报告随代码提供。文件查询还需要单独执行索引命令 |
| 只看到原文，未生成回答 | 检查是否开启模型、Ollama 是否运行，再检查页面上是否有引用校验提示 |
| 切到数据库后计划列表为空 | JSON 与数据库各自保存数据，切换配置不会自动迁移计划 |
| GitHub 提示限流 | 等待配额恢复，或在本机配置只读令牌后重启 API |

## 开发检查

运行 `npm test`、`npm run typecheck` 和 `npm run build`。首次运行浏览器测试前执行 `npx playwright install chromium`，再执行 `npm run test:e2e`。如需数据库集成测试，使用 `SCOUT_TEST_DB` 和可选的 `SCOUT_TEST_REDIS` 指向专用测试服务。

交互图和静态图共用 [maps.ts](../src/ui/maps.ts) 的双语内容。修改后执行 `npm run maps` 生成 SVG，再用 `npm run maps -- --check` 核对文档与应用是否一致。
