# 个人多端同步落地方案

目标：先不做商业化账号系统，只满足个人在 PC 和 iPhone 上随时查看、创建、修改内容，并能在联网后同步。

## 架构

```text
PC Web / Desktop
  -> localStorage 本地缓存
  -> Supabase entries 表
  -> Realtime 订阅云端变更

iPhone Expo App
  -> 本地状态 / 后续 SQLite
  -> Supabase entries 表
  -> Realtime 订阅云端变更

AI
  -> PC Web: VITE_AGENT_PROVIDER=direct 时直接调用用户自己的 LLM API
  -> iPhone Expo App: EXPO_PUBLIC_AGENT_PROVIDER=direct 时直接调用用户自己的 LLM API
  -> 本机 Agent API 仅作为可选增强，不再是多端独立使用的前置条件
```

## Supabase 初始化

1. 创建 Supabase 项目。
2. 打开 SQL Editor，执行 `docs/schema.sql`。
3. 在 SQL Editor 里创建一个个人 workspace：

```sql
insert into workspaces (id, owner_id, name)
values (
  gen_random_uuid(),
  gen_random_uuid(),
  'Personal Workspace'
)
returning id, owner_id;
```

4. 复制返回的：

- `id` -> `VITE_WORKSPACE_ID`
- `owner_id` -> `VITE_USER_ID`

第一版个人模式可以先不启用 RLS。只在你自己的设备上使用 anon key，不把项目公开给其他用户。

如果 Supabase 已经启用了 RLS，客户端会出现：

```text
new row violates row-level security policy for table "entries"
```

个人测试阶段可执行下面的最小策略，只允许 publishable/anon key 读写你的个人 workspace：

```sql
alter table entries enable row level security;

drop policy if exists "personal entries select" on entries;
drop policy if exists "personal entries insert" on entries;
drop policy if exists "personal entries update" on entries;
drop policy if exists "personal entries delete" on entries;

create policy "personal entries select"
on entries for select
to anon
using (
  workspace_id = 'cdd2d66b-96ad-458a-bbcb-8342fccbb234'::uuid
);

create policy "personal entries insert"
on entries for insert
to anon
with check (
  workspace_id = 'cdd2d66b-96ad-458a-bbcb-8342fccbb234'::uuid
  and user_id = 'd615e1d8-0fea-4875-96dc-0fed0e054144'::uuid
);

create policy "personal entries update"
on entries for update
to anon
using (
  workspace_id = 'cdd2d66b-96ad-458a-bbcb-8342fccbb234'::uuid
)
with check (
  workspace_id = 'cdd2d66b-96ad-458a-bbcb-8342fccbb234'::uuid
  and user_id = 'd615e1d8-0fea-4875-96dc-0fed0e054144'::uuid
);

create policy "personal entries delete"
on entries for delete
to anon
using (
  workspace_id = 'cdd2d66b-96ad-458a-bbcb-8342fccbb234'::uuid
);
```

这适合个人内测。后续商业化或公开分发时，应改为 Supabase Auth + `auth.uid()` 策略，不要继续使用匿名固定 workspace 策略。

## Web 环境变量

根目录 `.env`：

```env
VITE_DATA_SOURCE=supabase
VITE_AGENT_PROVIDER=direct
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=你的_supabase_publishable_key
VITE_WORKSPACE_ID=上一步返回的_workspace_id
VITE_USER_ID=上一步返回的_owner_id
VITE_LLM_BASE_URL=https://api.siliconflow.cn/v1
VITE_LLM_API_KEY=你的_大模型_key
VITE_LLM_MODEL=Qwen/Qwen3-32B
```

Supabase 控制台如果显示的是旧命名 `anon public key`，它等价于客户端可用的 publishable key，也可以填到 `VITE_SUPABASE_ANON_KEY`。不要把 `Secret key` 放进 Web 或 iPhone 环境变量。

检查连接和读写权限：

```powershell
npm run check:supabase
```

启动：

```powershell
npm run dev:restart
```

如果系统环境变量里已经配置了 `SILICONFLOW_API_KEY`，可以一键把 PC 与 iPhone 的本地 env 切到 Direct LLM 模式：

```powershell
npm run env:sync-direct
```

该命令会写入 `.env` 和 `mobile/.env`，不会在终端输出 key 内容。个人使用可以这样做；后续商业化不要把大模型 key 暴露在客户端，应改为服务端代理和账号鉴权。

## 当前同步策略

- `entriesRepository.list()` 优先读 Supabase。
- 读云端成功后写入本地 cache。
- 云端不可用时回退本地 cache。
- `upsert/delete/saveAll` 先更新本地 cache，再写 Supabase。
- Web 端通过 Supabase Realtime 订阅 `entries` 表变化，其他设备修改后会刷新当前页面。

## 冲突处理

第一版采用简单策略：

- 记录级别：最后写入覆盖。
- 文档内容：暂时整体存储在 `payload.document.blocks`，后续再拆到 `document_pages/document_blocks` 做 block 级合并。
- 每次文档修改会写入 `document.changes`，保留人工和 Agent 修改记录。

## iPhone 当前接入

移动端已经接入以下配置：

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `EXPO_PUBLIC_WORKSPACE_ID`
- `EXPO_PUBLIC_USER_ID`
- `EXPO_PUBLIC_AGENT_PROVIDER=direct`
- `EXPO_PUBLIC_LLM_BASE_URL`
- `EXPO_PUBLIC_LLM_API_KEY`
- `EXPO_PUBLIC_LLM_MODEL`

当前行为：

```text
启动读 Supabase entries
写入/删除同步 Supabase
Realtime 收到变更后刷新
离线时使用本地缓存
AI 优先直连用户自己的 LLM API
LLM 不可用时回退本地规则
```

第一版可以先用 AsyncStorage；更稳的离线体验再升级 SQLite。
