# Shell 命令 MCP 服务

本仓库实现受控 Shell 命令的 MCP（Model Context Protocol 模型上下文协议）服务，通过白名单与审计机制保证命令执行安全。

## 快速启动
- 准备环境：安装 Node.js ≥24.8.0 并执行 `npm install`。
- 运行脚本：
  ```bash
  ./scripts/start-mcp.sh --port 3333
  ```
- 启动脚本会：
  - 自动查找可用端口（若 3333 被占用会向上递增）。
  - 创建或复用 `config/whitelist.json5` 与 `logs/mcp` 目录。
  - 输出核心端点：
    - 执行：`http://127.0.0.1:<port>/mcp/commands/execute`
    - 状态：`http://127.0.0.1:<port>/mcp/commands/{requestId}/status`
    - 健康：`http://127.0.0.1:<port>/mcp/health`

## 健康检查与监控
- `/mcp/health` 返回 `ServiceHealthSnapshot`（服务健康快照），包含运行时长、并发执行数、最近一次白名单加载时间。
- 启动脚本日志中会打印当前白名单校验和，便于比对运维变更。
- 服务在收到 `SIGINT`/`SIGTERM` 时优雅关闭，停止白名单监听并释放端口。

## 热更新流程
- 编辑 `config/whitelist.json5` 后，调用：
  ```bash
  curl -X POST http://127.0.0.1:<port>/mcp/whitelist/reload \
    -H 'Content-Type: application/json' \
    -d '{"requestedBy":"ops-cli"}'
  ```
- 成功响应包含重载时间、启用条目数及最新校验和。
- 若重载失败，接口返回 500 并保留旧配置；失败原因会记录在审计日志内。

## 安全注意事项
- 服务仅监听 `127.0.0.1`，请使用 SSH 隧道或本地代理接入；禁止暴露公网。
- 白名单条目必须使用完整英文单词作为 `id`，严禁在命令及参数中拼接用户输入。
- 审计日志默认写入 `logs/mcp`，建议定期归档并限制访问权限。
- 不要直接修改 `node_modules` 或脚本以外的执行路径，所有变更应通过白名单配置完成。

## 测试
- 单元与集成测试：`npm run test`
- 契约测试：`npm run test:api`
- 并发隔离测试（阶段六新增）：`vitest run --include tests/integration/core/command-concurrency.integration.test.ts`
