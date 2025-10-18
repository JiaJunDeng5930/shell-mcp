# Phase 0 研究记录

## 决策 1：测试框架选择
- **Decision**：采用 Vitest 作为 TDD 工具，结合 `supertest` 覆盖 MCP HTTP 行为。
- **Rationale**：Vitest 原生支持 ESM 与 TypeScript，可快速运行 Node 服务单元测试；配合内置模拟能力方便隔离 `child_process.spawn`。`supertest` 可针对 Streamable HTTP 接口做端到端断言，满足宪章要求的测试驱动策略。
- **Alternatives considered**：
  - Jest：生态成熟但需额外配置以兼容 ESM，启动性能略逊。
  - Mocha + Chai：灵活但需自行整合断言与模拟库，维护成本更高。

## 决策 2：白名单配置与热更新策略
- **Decision**：使用 JSON5 配置文件存储白名单命令，服务启动时加载，并监听文件变动执行热更新，变更失败时回滚至前一版本。
- **Rationale**：JSON5 保留注释与简洁结构，便于运维审阅；文件监听无需新增守护进程，符合宪章“配置面最小化”与“无额外胶水层”要求；回滚策略保障安全性。
- **Alternatives considered**：
  - YAML：语法灵活但易出现缩进错误。
  - 环境变量：缺乏复杂结构支持，不利于多命令管理。

## 决策 3：MCP 服务结构与 `@modelcontextprotocol/sdk` 使用
- **Decision**：基于 `@modelcontextprotocol/sdk` 提供的 Streamable HTTP 服务器接口构建服务层，由核心命令执行模块暴露纯函数，SDK 仅负责协议封装。
- **Rationale**：保持核心业务（白名单校验、命令排队、输出整合）与协议适配解耦，满足宪章“内核优先、无胶水层”；Streamable HTTP 适合返回逐步命令输出，提升可观测性。
- **Alternatives considered**：
  - 直接使用 SDK 提供的命令执行示例：耦合度高，难以扩展审计功能。
  - 自行编写 HTTP 层：违背用户要求必须使用 SDK。

## 决策 4：`child_process.spawn` 安全使用模式
- **Decision**：统一通过受控执行器封装 `spawn`，强制 `cwd`、`env` 白名单、并默认禁用 shell，所有命令参数来自白名单条目模板渲染。
- **Rationale**：可避免命令注入、环境污染，同时提供细粒度资源限制（超时、输出截断），满足宪章的错误语义统一要求。
- **Alternatives considered**：
  - `exec`：缓冲整个输出，不适合流式响应。
  - 直接暴露 `spawn` 调用：调用方需处理安全细节，不符合信息隐藏原则。
