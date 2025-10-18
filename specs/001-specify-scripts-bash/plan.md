# 实施计划：Shell 命令 MCP 白名单执行

**分支**：`001-specify-scripts-bash` | **日期**：2025-10-17 | **规格**：[specs/001-specify-scripts-bash/spec.md](specs/001-specify-scripts-bash/spec.md)
**输入**：来自 `/specs/001-specify-scripts-bash/spec.md` 的功能规格

**说明**：本模板由 `/speckit.plan` 命令生成，执行流程参见 `.specify/templates/commands/plan.md`。

## 摘要

面向 ChatGPT 的 MCP 服务，需要在本地暴露受控 shell 命令执行能力：白名单命令校验、执行结果回传、审计日志以及可热更新的白名单配置。同时提供一键启动脚本，确保服务仅监听本地端口。技术栈锁定为本地 Node.js v24.8.0、`@modelcontextprotocol/sdk`（Streamable HTTP）与 `child_process.spawn`，设计需遵循宪章规定的内核优先和十五条软件设计要求。

## 技术背景

**语言/版本**：Node.js v24.8.0（本地环境）  
**主要依赖**：`@modelcontextprotocol/sdk`（Streamable HTTP 模式）、`child_process.spawn`  
**存储**：文件系统（白名单配置与执行审计日志，具体格式待定）  
**测试框架**：Vitest（单元测试）+ Supertest（协议级测试）  
**目标平台**：Linux 服务器（本地部署，监听 127.0.0.1 指定端口）  
**项目类型**：本地 CLI + 服务单体  
**性能目标**：白名单命令拒绝响应 ≤5 秒、首次启动到首条命令执行 ≤60 秒  
**约束**：仅允许运行白名单命令；禁止开放外网；遵循宪章“内核优先、无胶水层”  
**规模范围**：单节点、单实例运行；并发命令请求量低（值班场景，<10 并发）

## 宪章核对

*关卡：Phase 0 研究前必须全部通过，并在 Phase 1 设计完成后再次确认。*

- [x] 命名方案符合“命名语义严谨”原则，所有接口与实体使用完整英文单词且无版本后缀。（拟定核心命名：`CommandWhitelist`, `CommandExecutor`, `McpHttpServer`, `AuditTrailWriter`；详见 data-model.md 第 1-5 节）
- [x] 全部文档交付内容使用简体中文，并在需要时提供英文术语对照。（规格与计划均已遵守）
- [x] 明确测试驱动策略：已列出需优先编写且预期失败的测试。（首批测试：拒绝非白名单命令、允许白名单命令返回流式输出、热更新生效、启动脚本端口占用提示；参见 quickstart.md“运行测试”）
- [x] 架构改动落在核心抽象或模块边界，无新增适配层、胶水层。（核心模块划分为配置管理、命令执行、MCP 协议层与日志记录四部分，避免额外包装；见 plan.md“项目结构”）
- [x] 任务拆分对应原子化提交边界，每个阶段具备独立可提交成果。（预划分：配置加载基础设施、执行器与安全控制、MCP 接口适配、启动脚本；将进一步在 tasks.md 中细化）
- [x] 设计方案对照“软件设计要求”十五条逐条验证：模块深度、接口尺寸、错误语义、分层边界等均有落实或说明豁免理由。（Phase 1 设计输出已在 data-model.md、contracts/mcp-service.yaml、quickstart.md 中体现，后续实施前再次复核）

## 项目结构

### 文档产出（本功能）

```
specs/001-specify-scripts-bash/
├── plan.md              # 本文件（/speckit.plan 命令输出）
├── research.md          # Phase 0 输出（/speckit.plan 命令）
├── data-model.md        # Phase 1 输出（/speckit.plan 命令）
├── quickstart.md        # Phase 1 输出（/speckit.plan 命令）
├── contracts/           # Phase 1 输出（/speckit.plan 命令）
└── tasks.md             # Phase 2 输出（/speckit.tasks 命令生成）
```

### 源码结构（仓库根目录）

```
src/
├── core/                # 核心命令执行与接口暴露
├── config/              # 白名单配置解析与刷新
├── logging/             # 审计日志写入
├── scripts/             # 启动脚本与工具
└── cli/                 # MCP 服务启动入口

tests/
├── unit/
├── integration/
└── contract/
```

**结构结论**：项目将作为单体 Node 服务组织，核心能力集中于 `src/core`，配置解析与日志写入独立目录以保持高内聚，测试目录按单元、集成、契约拆分，符合宪章关于知识边界的要求。

## 复杂度跟踪

当前无需要登记的复杂度豁免事项。
