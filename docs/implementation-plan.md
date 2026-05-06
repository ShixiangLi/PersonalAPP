# AI智能协同助理第一版实施计划

## 第一版目标

第一版先交付一个可运行、可演示、可扩展的个人效率工作台。它需要证明三件事：

1. 用户可以用自然语言输入原始需求。
2. 系统可以把输入路由到备忘录、项目、研究、日程、记账五类结构化数据。
3. 前端可以用卡片流、时间轴、看板摘要和图表把结果优雅呈现。

## MVP 范围

- PC Web/PWA 响应式界面，兼容 iPhone 窄屏布局。
- 首页工作台：整体数据看板，集中展示今日/明日日程、账目概况、项目概况、科研概况和最近一次 Agent 操作。
- 五类内容模型：memo、project、research、daily、bookkeeping。
- 本地 Agent mock：模拟真实后端的 Router、结构化 JSON、置信度、trace。
- Notion-like 文档系统：项目和研究记录必须落成可持续编辑的页面，卡片只作为入口、状态和标签概览。
- AI 文档写入：用户在全局 AI 浮窗里要求完善研究计划、补充实施过程、追加风险和指标，Agent 返回结构化 patch 并写入文档。
- 本地持久化：先用 localStorage 保存 entries，后续替换为 Supabase。
- 深色/浅色主题切换。

## 暂不进入第一版的内容

- 真实硅基流动 API 调用。
- Supabase Auth/RLS/Realtime。
- iOS 原生权限、日历写入、语音识别。
- 完整离线冲突解决。
- 多用户协作。

这些能力会在第一版界面和数据契约稳定后接入。

## 里程碑

### Milestone 1：可运行 App 骨架

- Vite + React + TypeScript 项目。
- 图标与图表依赖。
- 全局主题、响应式布局、基础 PWA metadata。

### Milestone 2：核心交互闭环

- 自然语言输入台。
- 一键提交后进入 Agent mock。
- mock 返回结构化 entry。
- entry 进入卡片流并保存到本地。
- 如果 entry 是 project 或 research，同时创建 document page 和 document blocks。
- Agent trace 在侧栏展示。

### Milestone 3：五类业务卡片

- Memo：标签、摘要、关联灵感。
- Project：卡片展示进度和任务列，完整实施过程进入项目文档页。
- Research：卡片展示核心观点和可信度，完整研究问题、证据、计划和结论进入研究文档页。
- Daily：日程时间、事项描述、地点和待办。
- Bookkeeping：金额、分类、日期、趋势图。

### Milestone 4：AI 文档编辑闭环

- 文档系统采用 page + block + property 模型。
- Agent 根据用户指令输出 `create_page`、`append_blocks`、`rewrite_blocks`、`update_properties` 等结构化操作。
- 每次 AI 写入都生成 change log，可回滚、可审计。
- 前端先模拟 patch 应用，后续由后端负责 schema validation、权限校验和事务写入。

### Milestone 5：后端接入准备

- 固化 Entry/AgentRun/Transaction/Task 类型。
- 添加 Supabase schema 草案。
- 抽象 Agent Gateway 接口，后续替换 mock。

## Notion-like 产品范式

- 数据库：项目和研究都是数据库条目，拥有状态、标签、日期、owner、进度等属性。
- 页面：每个数据库条目都能打开为完整文档页面。
- 块编辑：正文由 heading、paragraph、todo、quote、callout 等 block 组成。
- 多视图：同一批数据可以展示为卡片流、看板、时间线和文档页。
- AI 写入：AI 不直接“随便改文本”，而是由全局浮窗识别意图和目标板块，生成可校验的结构化 patch，再写入 page/block/change log。
- 用户编辑：AI 生成的内容必须可人工改写、补充、删除和追加；用户修改同样进入 change log，避免把产品做成只读 AI 展示页。

## 显示策略

- 总览：只显示整体数据看板，不展示每个类别的详细标签和全量卡片流。
- 项目：只显示左侧文档入口栏和项目文档正文，AI 操作集成在右下角浮窗。
- 研究：只显示左侧文档入口栏和研究文档正文，AI 操作集成在右下角浮窗。
- 备忘、日程：显示对应分类的专注列表和当前工作区摘要。
- 记账：显示记账列表和消费图表。
- 记账：使用专用账本看板，分别统计收入、支出、净收支、报销收入、待报销金额、分类占比和流水明细。
- 自然语言输入：不常驻页面顶部，改为右下角浮窗触发，避免挤占工作区。

## 编辑策略

- 第一版文档默认显示 Markdown 渲染效果，点击“编辑 Markdown”后进入基础 textarea 编辑，不做复杂块编辑器。
- Markdown 保存后解析成内部 document blocks，方便后续升级为块编辑器。
- AI patch 支持 append、update、delete 三类操作；用户手动编辑和 AI 编辑都进入 change log。
- 记账类后续动作需要能更新上下文，例如“差旅已报销”会保留原差旅支出，同时新增一条 `direction=income`、`category=报销收入` 的收入记录，并与原支出互相关联。

## 接口层落地

- `EntriesRepository` 负责数据读写，当前包含 localStorage 和 Supabase 两种实现。
- `AgentGateway` 负责 AI 能力调用，当前包含 local mock 和 remote API 两种实现。
- `.env` 控制运行模式：`VITE_DATA_SOURCE=local|supabase`，`VITE_AGENT_PROVIDER=local|remote`。
- 前端 UI 不直接知道数据和模型来自哪里，后续接云端服务只替换 adapter 配置。
- `server/agent-api.mjs` 当前支持 `AGENT_PROVIDER=mock|siliconflow`，启动时会自动读取项目根目录 `.env`。硅基流动使用 OpenAI-compatible chat completions，并通过 JSON Mode / json_schema 生成结构化结果。

## 后续技术路径

第一版使用 Web/PWA 快速验证体验。第二阶段将业务类型、Agent Gateway 和 UI 组件抽到 shared 层，再引入 Expo iOS App。PC 桌面端在需要全局快捷键、托盘、剪贴板捕捉时使用 Tauri 包装。
