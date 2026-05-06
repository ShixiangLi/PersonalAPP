# AI 智能协同助理 iPhone App

本目录是 iPhone 端 Expo / React Native 应用。当前推荐先使用真机局域网联调，稳定后再走 EAS Development Build、Preview 包和 TestFlight。

## 1. 前置环境

- Node.js 与 npm 已安装，并已在仓库根目录执行过 `npm install`。
- iPhone 与开发电脑连接同一个 Wi-Fi。
- 关闭 iPhone 和电脑上的全局代理/VPN，或确保代理规则放行局域网地址。
- Windows 防火墙弹出 Node.js 访问提示时，允许“专用网络”访问。
- 构建安装包需要 Expo / EAS 账号；提交 TestFlight 需要 Apple Developer Program 账号。

## 2. 本机联调配置

根目录 `.env` 需要让 Agent API 监听局域网：

```env
PORT=8787
HOST=0.0.0.0
```

`mobile/.env` 需要指向开发电脑的局域网 IP，而不是 `127.0.0.1`：

```env
EXPO_PUBLIC_AGENT_API_BASE_URL=http://192.168.1.60:8787/api
```

如果电脑 IP 变化，重新查询后更新 `mobile/.env`：

```powershell
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object InterfaceAlias,IPAddress
```

## 3. 启动本机服务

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

## 4. Expo Go 真机联调

另开一个终端，在仓库根目录启动 Expo：

```powershell
npm run mobile:start:clear
```

然后：

1. iPhone 安装 Expo Go。
2. 用 Expo Go 扫描终端二维码。
3. 进入 App 后打开 AI 浮窗，发一条测试输入。
4. 如果请求失败，优先检查 `mobile/.env` 里的 IP、电脑防火墙、手机与电脑是否同一 Wi-Fi。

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

该方式适合小范围安装验证，不依赖本机 Metro，但 App 仍会访问 `mobile/.env` 构建时写入的 Agent API 地址。准备外网测试前，需要把后端部署到公网 HTTPS 地址，并更新 `EXPO_PUBLIC_AGENT_API_BASE_URL`。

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
- 后端 API 使用公网 HTTPS 地址。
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
