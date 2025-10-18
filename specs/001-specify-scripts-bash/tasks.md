---
description: "Shell 命令 MCP 白名单执行任务列表"
---

# 任务列表：Shell 命令 MCP 白名单执行

**输入**：来自 `/specs/001-specify-scripts-bash/` 的设计文档  
**前置条件**：plan.md（必需）、spec.md（用户故事定义必需）、research.md、data-model.md、contracts/

**测试要求**：遵循测试驱动开发，必须先编写失败的自动化测试，再执行实现任务。  
**组织方式**：任务按用户故事分组，保证每个故事都能独立实现、独立测试、独立交付。

## 格式说明：`[ID] [P?] [Story] 描述`
- **[P]**：可并行执行（文件互不冲突、无依赖）
- **[Story]**：关联的用户故事标签（如 US1、US2、US3）
- 描述中必须包含精确的文件路径

## 阶段一：初始化（本地 Node 基线）

**目标**：搭建 Node.js 24 ESM + TypeScript 项目骨架，准备测试工具链。  
**检查点**：npm 脚本、TypeScript 配置与测试框架可直接运行。

- [X] T001 在 src/core/.gitkeep、src/config/.gitkeep、src/logging/.gitkeep、src/cli/.gitkeep、src/scripts/.gitkeep、tests/unit/.gitkeep、tests/integration/.gitkeep、tests/contract/.gitkeep 创建目录占位文件
- [X] T002 在 package.json 定义 ESM TypeScript 项目脚本并添加 @modelcontextprotocol/sdk、typescript、tsx、vitest、supertest、json5 依赖
- [X] T003 在 tsconfig.json 配置 ESNext moduleResolution、严格检查与 src/**/* 编译输出
- [X] T004 在 vitest.config.ts 配置测试别名、运行环境与基础覆盖率阈值

---

## 阶段二：基础能力（阻塞项）

**目标**：完成核心领域模型、错误语义、配置加载与审计接口，为所有用户故事提供可靠基线。  
**检查点**：领域类型、白名单读取接口、审计抽象与依赖装配器均可被后续任务复用。

- [X] T005 在 src/core/domain/command-models.ts 定义 CommandWhitelistEntry、CommandExecutionRequest、CommandExecutionResult 类型及校验函数
- [X] T006 在 src/core/domain/system-models.ts 定义 AuditTrailEntry 与 ServiceHealthSnapshot 数据结构
- [X] T007 在 src/core/errors/mcp-error.ts 定义统一错误码、错误消息模板与序列化工具
- [X] T008 在 src/config/WhitelistRepository.ts 实现 JSON5 白名单读取、哈希校验与内存缓存接口
- [X] T009 [P] 在 src/logging/AuditTrailWriter.ts 定义审计日志写入接口与文件落盘契约
- [X] T010 在 src/core/runtime/ApplicationContext.ts 构建依赖装配器暴露白名单、执行器与日志接口工厂

---

## 阶段三：用户故事 1 - 受控命令执行（优先级：P1）🎯

**目标**：让 MCP 服务校验白名单并安全执行受控命令，返回流式输出与状态。  
**独立测试**：启动 MCP 服务，使用客户端执行白名单命令，确认输出与状态正确返回。

### 测试任务（必须失败后再实现）

- [X] T011 [P] [US1] 在 tests/contract/mcp/execute-command.contract.test.ts 编写 POST /mcp/commands/execute 接受白名单命令的契约测试（预期失败）
- [X] T012 [P] [US1] 在 tests/integration/core/command-executor.integration.test.ts 编写 CommandExecutor 成功流式返回的集成测试（预期失败）
- [X] T013 [P] [US1] 在 tests/unit/core/whitelist-guard.spec.ts 编写非白名单命令拒绝的单元测试（预期失败）

### 实现任务

- [X] T014 [US1] 在 src/core/execution/WhitelistGuard.ts 实现白名单匹配与参数约束校验
- [X] T015 [US1] 在 src/core/execution/CommandExecutor.ts 实现 child_process.spawn 执行、流式输出聚合与超时处理
- [X] T016 [US1] 在 src/core/execution/ExecutionStatusTracker.ts 实现请求状态跟踪与查询存储
- [X] T017 [US1] 在 src/cli/McpHttpServer.ts 集成 @modelcontextprotocol/sdk 并注入执行器、状态追踪与日志依赖
- [X] T018 [US1] 在 src/cli/routes/execute-command-route.ts 实现 /mcp/commands/execute 处理并写入审计记录
- [X] T019 [US1] 在 src/cli/routes/command-status-route.ts 实现 /mcp/commands/{requestId}/status 查询接口与错误转换
- [X] T020 [US1] 在 src/logging/FileAuditTrailWriter.ts 实现命令执行审计日志落盘与轮替策略

**检查点**：POST /mcp/commands/execute 与状态查询端点可独立运行并通过测试。

---

## 阶段四：用户故事 2 - 白名单扩展（优先级：P2）

**目标**：支持运维在不中断服务的情况下热更新白名单并立即生效。  
**独立测试**：更新白名单配置、触发热更新并执行新增命令确认成功。

### 测试任务

- [X] T021 [P] [US2] 在 tests/contract/mcp/reload-whitelist.contract.test.ts 编写 POST /mcp/whitelist/reload 成功与失败路径的契约测试（预期失败）
- [X] T022 [P] [US2] 在 tests/integration/config/whitelist-reload.integration.test.ts 编写白名单热更新生效的集成测试（预期失败）

### 实现任务

- [X] T023 [US2] 在 src/config/WhitelistWatcher.ts 实现文件监控、配置验证失败回滚与 checksum 计算
- [X] T024 [US2] 在 src/cli/routes/whitelist-reload-route.ts 实现 /mcp/whitelist/reload 控制器逻辑并返回校验摘要
- [X] T025 [US2] 在 src/core/runtime/ApplicationContext.ts 注入热更新通知以刷新 CommandExecutor 缓存
- [X] T026 [US2] 在 src/logging/FileAuditTrailWriter.ts 记录白名单重载事件与差异摘要

**检查点**：白名单热更新接口与核心执行器可独立测试并确保回滚安全。

---

## 阶段五：用户故事 3 - 一键启动服务（优先级：P3）

**目标**：提供一键脚本快速启动 MCP 服务并暴露健康检查。  
**独立测试**：执行启动脚本验证服务监听端口、健康检查通过且端口冲突时提示替代方案。

### 测试任务

- [X] T027 [P] [US3] 在 tests/integration/scripts/start-mcp-script.integration.test.ts 编写 ./scripts/start-mcp.sh 启动成功与端口占用回退流程测试（预期失败）
- [X] T028 [P] [US3] 在 tests/unit/scripts/start-mcp-script.spec.ts 编写端口探测与参数解析单元测试（预期失败）

### 实现任务

- [X] T029 [US3] 在 src/cli/bootstrap.ts 实现服务启动入口并解析 CLI 参数
- [X] T030 [US3] 在 scripts/start-mcp.sh 实现一键启动脚本、端口检查与错误指引
- [X] T031 [US3] 在 src/cli/routes/health-route.ts 实现 /mcp/health 返回 ServiceHealthSnapshot

**检查点**：启动脚本可独立运行、检测端口占用并暴露健康检查。

---

## 阶段六：收尾与跨切关注点

**目标**：完善文档、强化并发与可运维性，确保整体交付质量。  
**检查点**：文档同步实现、并发测试覆盖关键边界。

- [X] T032 在 specs/001-specify-scripts-bash/quickstart.md 更新启动、热更新与测试步骤以匹配实现
- [X] T033 [P] 在 README.md 添加 Shell MCP 启动、健康检查与安全注意事项章节
- [X] T034 在 tests/integration/core/command-concurrency.integration.test.ts 验证并发命令隔离与输出不交叉

---

## 依赖与执行顺序

### 阶段依赖
- **阶段一：初始化** → 无依赖，可立即开始。
- **阶段二：基础能力** → 依赖阶段一完成，阻塞全部用户故事。
- **阶段三：用户故事 1** → 依赖阶段二完成后可启动，提供核心执行能力。
- **阶段四：用户故事 2** → 依赖阶段三提供的执行与日志实现，确保热更新影响面明确。
- **阶段五：用户故事 3** → 依赖阶段三的服务端点与阶段四的配置刷新，以便脚本校验健康状态。
- **阶段六：收尾** → 依赖所有用户故事完成后执行。

### 用户故事依赖
- **US1（P1）**：完成基础能力后即可开发，其他故事均依赖其输出。
- **US2（P2）**：依赖 US1 的执行器与审计设施；完成后可独立验证。
- **US3（P3）**：依赖 US1 的服务端点与 US2 的热更新状态字段，以便脚本输出状态。

### 用户故事内部顺序
- 测试任务（T011-T013、T021-T022、T027-T028）必须先编写并验证失败。
- 模型与执行核心（T014-T016、T023-T025、T029-T031）在测试准备好后实现。
- 路由与脚本任务（T017-T020、T024、T030-T031）依赖核心实现。

---

## 并行机会
- **用户故事 1**：T011-T013 均标记为 [P]，可并行编写不同层级测试；实现阶段可在 T014 完成后，T017（服务集成）与 T020（审计落盘）由不同成员并行推进。
- **用户故事 2**：T021 与 T022 可并行覆盖契约与集成测试；实现时 T023 专注文件监控，T026 聚焦审计扩展，可与 T024、T025 协调并行。
- **用户故事 3**：T027、T028 可并行覆盖脚本端到端与单元测试；实现阶段 T029（bootstrap）与 T031（health 路由）在接口确定后可同步进行，而 T030 聚焦 Shell 脚本。
- **跨阶段**：阶段六中文档更新（T032、T033）可在功能冻结后并行处理，与并发测试（T034）互不冲突。

---

## 实施策略

### MVP 优先（仅交付用户故事 1）
1. 完成阶段一与阶段二，确保基础设施可靠。
2. 先完成 T011-T013 使测试失败，再实现 T014-T020。
3. 运行契约与集成测试，验证受控命令执行与状态查询可用。

### 渐进式交付
1. 在 MVP 基础上继续阶段四，完成热更新能力并通过 T021-T026。
2. 推进阶段五，实现启动脚本与健康检查（T027-T031）。
3. 完成阶段六，确保文档同步与并发回归（T032-T034）。

### 多人并行策略
1. 团队共同完成阶段一、阶段二的准备工作。
2. 将 US1、US2、US3 分配给三位成员，分别主导对应阶段的测试与实现。
3. 阶段六由测试与文档成员并行处理，最终统一回归。
