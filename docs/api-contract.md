# Agent Gateway API Contract

前端现在只依赖 `AgentGateway` 接口。真实后端只要实现下面两个端点，就可以替换本地 mock。

当前仓库已提供一个最小 Node mock 服务：

```bash
npm run agent:dev
```

健康检查：

```bash
curl http://127.0.0.1:8787/api/health
```

切换到硅基流动：

```bash
AGENT_PROVIDER=siliconflow
SILICONFLOW_API_KEY=你的_key
SILICONFLOW_BASE_URL=https://api.siliconflow.com/v1
SILICONFLOW_MODEL=Qwen/Qwen3-32B
SILICONFLOW_RESPONSE_FORMAT=json_object
npm run agent:dev
```

`server/agent-api.mjs` 会自动读取项目根目录 `.env`，因此推荐把上面的服务端变量放入 `.env`，不要写入 `.env.example` 或提交到仓库。

默认使用 JSON Mode，并在服务端做二次校验和字段补齐。若模型支持更严格的 Structured Outputs，可把 `SILICONFLOW_RESPONSE_FORMAT` 改为 `json_schema`。

## POST /api/agent/route

只做意图识别，不创建 entry。该接口用于调试 Router Agent 和回归测试。

服务端会先调用 LLM Router 输出 `type`、`intent`、`confidence`、`reasoning` 和可选字段；随后使用高置信规则做安全校验。典型纠偏包括：

- 输入包含明确日期、周几、时间点、出行路线、车站/机场/航班/高铁，但 LLM 判为 `memo`，服务端纠偏为 `daily`。
- 输入同时包含金额和消费/收入/报销信号，但 LLM 判到其他类型，服务端纠偏为 `bookkeeping`。
- LLM Router 超时或不可用时，使用服务端规则兜底，并在 `reasoning` 中说明。

### Request

```json
{
  "input": "这周五要从北京南站去徐州站"
}
```

### Response

```json
{
  "route": {
    "type": "daily",
    "intent": "daily.create_schedule",
    "confidence": 0.92,
    "reasoning": "LLM Router 选择 daily.create_schedule，服务端规则未发现冲突。",
    "needsConfirmation": false,
    "extracted": {
      "date": "2026-05-08",
      "location": "北京南站 -> 徐州站"
    },
    "corrected": false,
    "fallbackType": "daily",
    "signals": {
      "hasScheduleTime": true,
      "hasTravelEvent": true,
      "hasBookkeeping": false
    }
  }
}
```

路由回归测试：

```bash
npm run check:router
```

## POST /api/agent/ingest

把自然语言输入转成结构化 entry。项目和研究类型必须同时返回 document page 数据。

### Request

```json
{
  "input": "把 AI 协同助理第一版拆成三周计划，生成项目实施文档"
}
```

### Response

```json
{
  "entry": {
    "id": "entry-uuid",
    "type": "project",
    "title": "AI协同助理第一版计划",
    "summary": "已生成项目实施文档、任务清单和里程碑。",
    "tags": ["项目", "MVP"],
    "occurredAt": "2026-04-27T10:00:00+08:00",
    "createdAt": "2026-04-27T10:00:00+08:00",
    "confidence": 0.91,
    "payload": {
      "progress": 8,
      "document": {
        "path": "/Projects/AI协同助理/第一版实施计划.md",
        "status": "draft",
        "owner": "我",
        "lastEditedAt": "2026-04-27T10:00:00+08:00",
        "properties": [
          { "label": "阶段", "value": "计划中" }
        ],
        "blocks": [
          { "id": "block-1", "type": "heading", "text": "项目目标" },
          { "id": "block-2", "type": "paragraph", "text": "..." }
        ],
        "changes": [
          {
            "id": "change-1",
            "at": "2026-04-27T10:00:00+08:00",
            "actor": "agent",
            "summary": "创建项目实施文档。"
          }
        ]
      }
    },
    "ui": {
      "card": "project_board",
      "accent": "iris",
      "icon": "kanban"
    }
  },
  "trace": {
    "id": "trace-uuid",
    "input": "用户原始输入",
    "intent": "project.create_plan",
    "model": "siliconflow-or-other-model",
    "confidence": 0.91,
    "outputPreview": "生成项目实施文档。",
    "steps": [
      { "label": "意图路由", "detail": "project.create_plan", "status": "done" }
    ]
  }
}
```

## POST /api/agent/document-patch

根据自然语言修改项目或研究文档。后端应生成结构化 patch，完成权限校验和 schema validation 后写入数据库。Patch 必须同时支持新增、修改和删除。

### Request

```json
{
  "entry": {
    "id": "entry-uuid",
    "type": "research",
    "title": "上下文策略研究",
    "payload": {
      "document": {
        "path": "/Research/AI协同助理/上下文策略研究.md",
        "blocks": []
      }
    }
  },
  "instruction": "补充评估指标和待确认问题"
}
```

### Response

```json
{
  "entry": {
    "id": "entry-uuid",
    "type": "research",
    "payload": {
      "document": {
        "blocks": [
          { "id": "block-new", "type": "heading", "text": "评估指标" }
        ],
        "changes": [
          {
            "id": "change-new",
            "at": "2026-04-27T10:12:00+08:00",
            "actor": "agent",
            "summary": "AI 修改：补充评估指标"
          }
        ]
      }
    }
  },
  "trace": {
    "id": "trace-uuid",
    "input": "补充评估指标和待确认问题",
    "intent": "research.document.patch",
    "model": "siliconflow-or-other-model",
    "confidence": 0.89,
    "outputPreview": "已写入文档 patch。",
    "steps": []
  }
}
```

模型侧建议返回以下 patch 字段：

```json
{
  "summary": "文档摘要更新",
  "changeSummary": "删除过时风险，新增评估指标",
  "appendBlocks": [
    { "type": "heading", "text": "评估指标" }
  ],
  "updateBlocks": [
    { "id": "block-1", "text": "改写后的内容" }
  ],
  "deleteBlockIds": ["block-2"],
  "updateProperties": [
    { "label": "状态", "value": "review" }
  ]
}
```

## 后端处理建议

- Router 输出 intent 和目标 entry/page。
- Document Agent 读取页面 block、属性、最近 change log。
- LLM 只返回结构化操作：`create_page`、`append_blocks`、`rewrite_blocks`、`update_properties`。
- 服务端用事务写入 `entries`、`document_pages`、`document_blocks`、`document_changes`、`agent_file_operations`。
- 前端通过 Supabase Realtime 订阅 page/block/change 更新。
