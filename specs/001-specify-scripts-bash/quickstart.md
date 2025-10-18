# 快速上手：Shell 命令 MCP（Model Context Protocol 模型上下文协议）白名单执行

## 运行前准备
- 安装 Node.js v24.8.0（或兼容的 24.x 版本），确认 `node --version` 输出符合要求。
- 在仓库根目录执行 `npm install` 安装依赖，确保 `node_modules/.bin/tsx` 可用。
- 准备白名单配置文件 `config/whitelist.json5`。模板示例：
  ```json5
  [
    {
      id: "check-disk-usage",
      executable: "df",
      argumentsTemplate: ["-h"],
      enabled: true
    }
  ]
  ```

## 一键启动脚本
```bash
# --port/-p 指定期望端口，脚本会自动寻找可用端口
# --whitelist 指定白名单配置路径（默认 config/whitelist.json5）
# --logs 指定审计日志目录（默认 logs/mcp）
./scripts/start-mcp.sh --port 3333
```
- 脚本会调用 `src/cli/bootstrap.ts`：
  - 自动创建白名单目录与审计日志目录。
  - 通过 `ensureAvailablePort`（端口查找函数）检测端口是否占用，如占用会向上递增端口并提示实际监听端口。
  - 启动 MCP HTTP 服务并输出关键端点：
    - 命令执行：`http://127.0.0.1:<port>/mcp/commands/execute`
    - 状态查询：`http://127.0.0.1:<port>/mcp/commands/{requestId}/status`
    - 健康检查：`http://127.0.0.1:<port>/mcp/health`
  - 终端还会显示当前白名单文件路径、校验和以及审计日志目录。

## 连接 ChatGPT MCP 客户端
1. 在 ChatGPT 中添加新的 MCP 工具，协议选择 Streamable HTTP。
2. 设置执行端点为 `http://127.0.0.1:<port>/mcp/commands/execute`。
3. 发送示例 JSON 请求：
   ```json
   {
     "commandId": "check-disk-usage",
     "arguments": ["-h"],
     "timeoutSeconds": 30,
     "requestedBy": "local-demo"
   }
   ```
4. 观察返回的流式事件（`stdout`/`stderr`/`status`），验证输出与本地命令一致。

## 热更新白名单
```bash
curl -X POST http://127.0.0.1:<port>/mcp/whitelist/reload \
  -H 'Content-Type: application/json' \
  -d '{"requestedBy":"ops-cli"}'
```
- 路由会触发 `WhitelistWatcher` 重载配置并返回：
  - `reloadedAt`：ISO 8601 时间戳。
  - `activeEntries`：当前启用条目数。
  - `checksum`：最新白名单哈希。
- 若校验失败，接口返回 500，并附带最近一次有效配置的校验和；服务保持旧版本配置不中断。
- 成功重载将写入审计日志文件，记录变更差异摘要。

## 运行测试
```bash
npm run test             # Vitest 执行单元与集成测试
npm run test:api         # Supertest 契约测试（仅运行 tests/contract）
```
- 建议按照任务列表的顺序执行测试驱动开发：
  1. 单元：`tests/unit/core/whitelist-guard.spec.ts` 验证拒绝非白名单命令。
  2. 集成：`tests/integration/core/command-executor.integration.test.ts` 验证流式输出。
  3. 契约：`tests/contract/mcp/execute-command.contract.test.ts` 覆盖执行端点。
  4. 热更新：`tests/integration/config/whitelist-reload.integration.test.ts`。
  5. 启动脚本：`tests/integration/scripts/start-mcp-script.integration.test.ts` 与 `tests/unit/scripts/start-mcp-script.spec.ts`。
  6. 并发：`tests/integration/core/command-concurrency.integration.test.ts`（验证并发命令隔离，需在阶段六补充并保持失败→实现→通过的流程）。
