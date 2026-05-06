# AI智能协同助理

自然语言驱动的个人效率与知识管理 App 第一版原型。

## 当前版本

这是一个 Vite + React + TypeScript 实现的 PC Web/PWA MVP，界面按未来 iPhone/Expo 端的响应式体验设计。当前已包含：

- AI 浮窗：点击右下角 AI 按钮，用自然语言创建、修改、删除内容，并按当前板块给出快捷操作。
- 本地 Agent mock：模拟意图识别、路由、JSON 输出、文档生成、文档修改和 trace。
- 五类业务卡片：备忘录、项目进展、研究记录、日程、记账。
- 项目/研究文档系统：卡片只作为入口，完整实施过程和研究进展进入文档页面。
- 文档 AI 写入：项目/研究不再放右侧功能区，统一通过 AI 浮窗追加、改写或删除文档内容。
- 用户手动编辑：项目/研究默认显示 Markdown 渲染效果，点击后进入基础 Markdown 编辑。
- 后续动作适配：例如先记录“出差差旅花费1000”，再输入“差旅已报销”，系统会保留原支出并新增一条报销收入。
- 记账看板：按收入、支出、净收支、报销已收、待报销、分类占比和流水明细进行统计。
- 本地持久化：记录保存到 localStorage。
- 数据访问层：UI 通过 Repository 读写数据，可切换 localStorage / Supabase。
- Agent Gateway：UI 通过 Gateway 调用模型能力，可切换 local mock / remote API。
- Agent 调用优化：AI 浮窗内可开关 Qwen3 thinking；关闭时响应更快，开启时适合研究/项目长方案和复杂文档改写。
- 调研增强研究文档：研究类请求会先生成检索计划，再调用 OpenAlex / Semantic Scholar 获取真实论文来源，最后让模型基于检索资料生成研究计划；后续在 AI 浮窗继续沟通时，也会再次检索并以 patch 形式持续丰富文档。
- 响应式布局：桌面双栏工作台，移动端底部导航。
- 深色/浅色模式。
- 总览数据看板：集中展示今日/明日日程、账目概况、项目概况、科研概况和最近一次 Agent 操作。

## 运行

```bash
npm install
npm run dev
```

启动 iPhone/Expo 端：

```bash
npm run mobile:start
```

真机联调时，在 `mobile/.env` 配置：

```bash
EXPO_PUBLIC_AGENT_API_BASE_URL=http://你的电脑局域网IP:8787/api
```

启动本地 Agent API mock：

```bash
npm run agent:dev
```

使用硅基流动作为 Agent API provider。服务端会自动读取项目根目录 `.env`：

```bash
AGENT_PROVIDER=siliconflow
SILICONFLOW_API_KEY=你的_key
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1
SILICONFLOW_MODEL=Qwen/Qwen3-32B
SILICONFLOW_LIGHT_THINKING_BUDGET=32
SILICONFLOW_HEAVY_THINKING_BUDGET=64
SILICONFLOW_RESEARCH_TIMEOUT_MS=45000
SILICONFLOW_PATCH_ENABLE_THINKING=false
npm run agent:dev
```

Windows 开启系统代理时，`server/agent-api.mjs` 会自动读取系统代理并让 Node fetch 走代理；需要强制直连时可设置 `AGENT_PROXY_MODE=direct`。

如果模型生成等待偏长，可以先在 AI 浮窗关闭“深度思考”；仍偏慢再调低这些服务端参数：`SILICONFLOW_REQUEST_TIMEOUT_MS`、`SILICONFLOW_RESEARCH_TIMEOUT_MS`、`SILICONFLOW_LIGHT_THINKING_BUDGET`、`SILICONFLOW_HEAVY_MAX_TOKENS`、`SILICONFLOW_HEAVY_THINKING_BUDGET`、`SILICONFLOW_PATCH_MAX_TOKENS`。研究类请求会额外做真实资料检索，模型超时后也会保留检索资料并生成可继续扩写的草稿。当前实现会在 trace 中显示本次模型调用耗时、thinking 开关和预算。

研究检索可选配置：

```bash
OPENALEX_MAILTO=你的邮箱 # 可选，OpenAlex polite pool
RESEARCH_SOURCE_TIMEOUT_MS=8000
RESEARCH_SOURCE_LIMIT=10
RESEARCH_MIN_RELEVANCE_SCORE=4
```

快速校验 SiliconFlow：

```bash
npm run check:siliconflow -- -Mode proxy -TimeoutSec 20
```

切换前端到远程 Agent API：

```bash
VITE_AGENT_PROVIDER=remote
VITE_AGENT_API_BASE_URL=http://127.0.0.1:8787/api
```

当前前端只有在存在 `.env` 且设置 `VITE_AGENT_PROVIDER=remote`、`VITE_AGENT_API_BASE_URL=http://127.0.0.1:8787/api` 后才会调用远程 Agent API。

## 构建

```bash
npm run build
```

## 关键目录

- `src/App.tsx`：第一版主界面与交互闭环。
- `src/services/agentMock.ts`：本地 Agent Router、结构化输出和文档 patch 生成 mock。
- `src/repositories/entriesRepository.ts`：本地与 Supabase 数据访问适配层。
- `src/gateways/agentGateway.ts`：本地与远程 Agent API 适配层。
- `src/config/env.ts`：运行模式和环境变量配置。
- `server/agent-api.mjs`：最小 Agent API 服务，支持 mock 与硅基流动/OpenAI-compatible provider。
- `mobile/App.tsx`：Expo iPhone 端第一版工作台，AI 浮窗会优先调用同一个 Agent API，失败时回退本地规则。
- `mobile/eas.json`：iOS development、simulator、preview、production 构建配置。
- `docs/mobile-roadmap.md`：iPhone 端后续开发路线。
- `src/data/seed.ts`：演示数据、输入示例、图表数据。
- `src/types.ts`：Entry、AgentTrace、Payload 等核心类型。
- `docs/implementation-plan.md`：第一版落地计划。
- `docs/schema.sql`：后续 Supabase/Postgres schema 草案。
- `docs/api-contract.md`：Agent Gateway API 契约。

## 下一步

1. 执行 `docs/schema.sql` 并配置 `.env` 切换到 Supabase，实现多端云同步。
2. 抽出 shared 业务层，为 Web 与 Expo iOS App 复用同一套 Agent 结果归一化逻辑。
3. 接入语音识别、iPhone 日历权限和离线 mutation queue。
4. 为研究/项目文档增加引用来源、版本 diff 和导出能力。
