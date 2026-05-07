# AI 智能协同助理 iPhone App

本目录是 iPhone 端 Expo / React Native 应用。当前推荐个人使用模式为 `Supabase 同步 + Direct LLM`：手机可以独立使用流量运行，不依赖电脑上的本机 Agent API。

## 1. 前置环境

- Node.js 与 npm 已安装，并已在仓库根目录执行过 `npm install`。
- Expo Go 联调时，iPhone 与开发电脑需要同一个 Wi-Fi。
- Direct LLM + Supabase 的实际使用阶段，iPhone 只要能联网即可，可以使用蜂窝流量。
- 构建安装包需要 Expo / EAS 账号；提交 TestFlight 需要 Apple Developer Program 账号。

## 2. 独立使用配置

根目录执行：

```powershell
npm run env:sync-direct
```

该命令会从系统环境变量 `SILICONFLOW_API_KEY` 读取 key，写入根目录 `.env` 和 `mobile/.env`：

```env
VITE_AGENT_PROVIDER=direct
VITE_LLM_BASE_URL=https://api.siliconflow.cn/v1
VITE_LLM_MODEL=Qwen/Qwen3-32B

EXPO_PUBLIC_AGENT_PROVIDER=direct
EXPO_PUBLIC_LLM_BASE_URL=https://api.siliconflow.cn/v1
EXPO_PUBLIC_LLM_MODEL=Qwen/Qwen3-32B
```

同时确认 `mobile/.env` 有同一个 Supabase 项目：

```env
EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=你的_supabase_publishable_key
EXPO_PUBLIC_WORKSPACE_ID=你的_workspace_id
EXPO_PUBLIC_USER_ID=你的_user_id
```

这些值要和根目录 `.env` 中的 `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`、`VITE_WORKSPACE_ID`、`VITE_USER_ID` 保持一致。配置后，iPhone 端会读写 Supabase `entries` 表，并通过 Realtime 接收 PC 端变更。离线或云端不可用时会使用本地 AsyncStorage 缓存。

## 3. Expo Go 真机联调

在仓库根目录启动 Expo：

```powershell
npm run mobile:start:clear
```

然后：

1. iPhone 安装 Expo Go。
2. 用 Expo Go 扫描终端二维码。
3. 进入 App 后打开 AI 浮窗，发一条测试输入。
4. 修改内容后，在 PC Web 刷新或等待 Realtime，同步内容应出现在同一 Supabase workspace。

## 4. 可选：本机 Agent API 联调

如果要测试本机 Agent API，而不是 Direct LLM，再把 `EXPO_PUBLIC_AGENT_PROVIDER=remote`，并让 `mobile/.env` 指向开发电脑的局域网 IP，而不是 `127.0.0.1`：

```env
EXPO_PUBLIC_AGENT_PROVIDER=remote
EXPO_PUBLIC_AGENT_API_BASE_URL=http://192.168.1.60:8787/api
```

如果电脑 IP 变化，重新查询后更新 `mobile/.env`：

```powershell
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object InterfaceAlias,IPAddress
```

启动本机服务：

在仓库根目录启动 Agent API：

```powershell
npm run agent:dev
```

在电脑浏览器验证：

```text
http://127.0.0.1:8787/api/health
http://192.168.1.60:8787/api/health
```

第二个地址能打开，才说明 iPhone 可以访问后端。

Expo Go 适合快速看 UI 和 JS 逻辑。后续如果接入语音、日历、通知等原生能力，建议使用 Development Build。

## 5. EAS Development Build

登录 EAS：

```powershell
cd mobile
npx eas-cli login
npx eas-cli whoami
cd ..
```

构建 iPhone 真机开发包：

```powershell
npm run mobile:build:ios:dev
```

EAS 会引导配置 Apple 账号、证书和描述文件。构建完成后，用二维码或链接安装到 iPhone。安装后再运行：

```powershell
npm run mobile:start:clear
```

用 iPhone 打开 Development Build，它会连接本机 Metro 服务。

## 6. 内部测试包

构建可分发的内部测试包：

```powershell
npm run mobile:build:ios:preview
```

该方式适合小范围安装验证，不依赖本机 Metro。若使用 Direct LLM 模式，安装包会使用构建时写入的 Supabase 和 LLM 配置，不需要本机 Agent API；若切到 remote 模式，才需要把后端部署到公网 HTTPS 地址，并更新 `EXPO_PUBLIC_AGENT_API_BASE_URL`。

## 7. TestFlight / 正式包

构建生产包：

```powershell
npm run mobile:build:ios:production
```

提交到 App Store Connect：

```powershell
npm run mobile:submit:ios:production
```

提交前建议确认：

- `mobile/app.json` 的 `ios.bundleIdentifier` 与 Apple Developer 后台一致。
- Direct LLM 模式下确认 Supabase 与 LLM 配置有效；remote 模式下确认后端 API 使用公网 HTTPS 地址。
- 关闭 mock fallback 或明确标记测试环境。
- 隐私权限文案、图标、启动图和应用名称已经准备好。

## 8. 常用检查

```powershell
npm run mobile:typecheck
npm run mobile:doctor
```

服务关闭方式：

- Agent API 或 Expo 所在终端按 `Ctrl + C`。
- 如果端口被占用，先找进程再结束：

```powershell
Get-NetTCPConnection -LocalPort 8787 | Select-Object OwningProcess
Stop-Process -Id <PID>
```
