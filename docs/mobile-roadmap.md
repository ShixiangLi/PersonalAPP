# iPhone 端开发路线

## 当前已启动

- 使用 Expo + React Native + TypeScript 建立 `mobile/` 独立应用。
- 复刻第一版核心信息架构：总览、备忘、项目、研究、日程、记账。
- 移动端总览只展示整体数据看板：今日/明日日程、账目概况、项目概况、科研概况。
- 项目/研究使用移动端文档阅读视图：顶部文档入口栏 + 正文预览 + 变更记录。
- AI 操作使用底部浮窗，支持创建账目、报销入账、移动端文档草稿 patch。
- AI 浮窗已接入 Web 端同一个 Agent API，地址通过 `EXPO_PUBLIC_AGENT_API_BASE_URL` 配置。模拟器/桌面调试可用 `127.0.0.1`，真机调试时需要换成电脑局域网 IP。
- 已补齐 `eas.json` 和 `expo-dev-client`，支持 development client、iOS simulator build、internal preview 和 production build 四类构建。

## 下一阶段

1. 抽出 Web 与 Mobile 共享的 `types`、mock agent、数据转换和业务规则。
2. 将移动端数据层从内存 state 升级为 `AsyncStorage` 或 SQLite，并与 Supabase Realtime 同步。
3. 接入 `AsyncStorage` 或 SQLite 做离线缓存，再与 Supabase Realtime 合并。
4. 增加 iOS 权限能力：语音输入、日历写入、通知提醒。
5. 引入 Expo Router 或原生导航，把文档详情、账本详情和 AI 会话拆成独立页面。
