# shell-mcp 开发指引

自动汇总计划输出。最近更新：2025-10-17。

## 当前技术栈
- 001-specify-scripts-bash：Node.js v24.8.0、`@modelcontextprotocol/sdk`（Streamable HTTP）、`child_process.spawn`、Vitest、Supertest、JSON5。

## 项目结构
```
src/
├── core/        # 命令执行与安全控制
├── config/      # 白名单解析、热更新
├── logging/     # 审计日志写入
├── scripts/     # 启动与运维脚本
└── cli/         # MCP 服务入口

tests/
├── unit/
├── integration/
└── contract/
```

## 常用命令
- `./scripts/start-mcp.sh --port <PORT>`：启动 MCP 服务，仅监听 127.0.0.1。
- `npm run test`：执行 Vitest 单元测试。
- `npm run test:api`：使用 Supertest 运行契约测试。
- `curl -X POST http://127.0.0.1:<PORT>/mcp/whitelist/reload`：触发白名单热更新。

## 代码风格
- 命名全部使用通顺英文单词，不得出现版本后缀。
- 注释与文档统一使用简体中文，首次出现的英文术语需并列中文说明。
- 严格遵循 TDD：先写失败测试再实现代码。
- 结构改动必须覆盖核心抽象，禁止新增胶水或适配层。

## 最新特性
- 001-specify-scripts-bash：规划受控 shell 命令 MCP 服务及一键启动脚本。

<!-- MANUAL ADDITIONS START -->
<!-- MANUAL ADDITIONS END -->
