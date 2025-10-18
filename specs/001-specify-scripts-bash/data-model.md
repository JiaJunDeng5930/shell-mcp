# 数据模型设计：Shell 命令 MCP 白名单执行

## 1. CommandWhitelistEntry（命令白名单条目）
- **职责**：描述被授权执行的单个 shell 命令及其参数约束。
- **关键字段**：
  - `id`：字符串，唯一标识符（如 `check-disk-usage`），用于审计与配置差异比较。
  - `executable`：字符串，不含路径的可执行文件名称，例如 `df`。
  - `argumentsTemplate`：数组或模板字符串，定义允许的参数组合与占位符。
  - `parameterConstraints`：键值对，限定可替换占位符的取值范围、枚举或正则。
  - `workingDirectory`：可选字符串，允许的工作目录，默认服务运行目录。
  - `enabled`：布尔值，标识命令是否生效。
- **校验规则**：
  - `id` 必须唯一且使用中划线分隔的完整英文单词。
  - `executable` 禁止包含路径分隔符，防止绕过白名单。
  - `argumentsTemplate` 不得为空数组，至少包含一组可执行参数。
  - `parameterConstraints` 中的每个规则必须覆盖模板中的所有占位符。
  - 当 `enabled=false` 时命令不可执行，但记录需保留以便审计。
- **状态变化**：
  - `新增`：配置文件中出现新的 `id`。
  - `更新`：同 `id` 的字段发生更改需记录版本差异。
  - `禁用`：`enabled` 由 `true` 改为 `false`，执行器拒绝该命令。

## 2. CommandExecutionRequest（命令执行请求）
- **职责**：封装 MCP 客户端发起的一次命令执行请求。
- **关键字段**：
  - `requestId`：UUID，用于追踪多步骤流式输出。
  - `commandId`：引用 `CommandWhitelistEntry.id`。
  - `resolvedArguments`：数组，白名单模板渲染后的实际参数列表。
  - `requestedAt`：时间戳（ISO 8601），记录请求时间。
  - `requestedBy`：字符串，来源标识，例如 MCP 会话或用户标识。
  - `timeoutSeconds`：数值，执行超时阈值。
- **校验规则**：
  - `commandId` 必须存在于当前启用的白名单条目中。
  - `resolvedArguments` 必须严格符合条目的参数约束。
  - `timeoutSeconds` 应在运维策略设定的范围内（默认 30 秒，最大 300 秒）。
- **状态变化**：
  - `Received`：请求进入队列等待执行。
  - `Running`：执行器已调用 `child_process.spawn`。
  - `Completed`：命令成功退出。
  - `Failed`：命令非零退出码或执行器错误。
  - `Rejected`：未通过白名单校验或命令被禁用。

## 3. CommandExecutionResult（命令执行结果）
- **职责**：记录一次执行的输出、状态与元数据。
- **关键字段**：
  - `requestId`：对应 `CommandExecutionRequest.requestId`。
  - `status`：枚举（`SUCCEEDED`、`FAILED`、`REJECTED`、`TIMEOUT`、`INTERRUPTED`）。
  - `stdoutChunks`：数组，按流式顺序存储输出片段。
  - `stderrChunks`：数组，存储错误输出片段。
  - `exitCode`：整数，成功为 0；若被拒绝则为空。
  - `finishedAt`：时间戳。
  - `auditReference`：引用 `AuditTrailEntry.id`。
- **校验规则**：
  - `stdoutChunks` 与 `stderrChunks` 的累计长度须在配置限制内（例如 1MB）。
  - 当 `status=REJECTED` 时，`exitCode` 必须为空，且附带拒绝原因。
  - 当 `status=TIMEOUT` 时必须记录触发超时的阈值。
- **状态变化**：
  - `Aggregating`：执行过程中持续写入输出片段。
  - `Finalized`：命令结束后冻结结果并关联审计记录。

## 4. AuditTrailEntry（审计日志条目）
- **职责**：提供可回放的执行记录，满足安全审计。
- **关键字段**：
  - `id`：时间排序的字符串（如 `20251017T103000Z-uuid`）。
  - `requestId`：关联的 `CommandExecutionRequest.requestId`。
  - `commandSignature`：将命令、参数、执行上下文组合而成的摘要文本。
  - `requestedBy`：执行发起方。
  - `outcome`：与 `CommandExecutionResult.status` 同步。
  - `durationMs`：执行所耗时间。
  - `logFilePath`：可选，若审计落盘则存储相对路径。
  - `notes`：可选，记录安全联络或运维备注。
- **校验规则**：
  - 必须在结果最终化时写入，禁止延迟批量写入。
  - `logFilePath` 如存在，需指向只读目录，防止篡改。

## 5. ServiceHealthSnapshot（服务健康快照）
- **职责**：向一键启动脚本和监控提供当前服务状态。
- **关键字段**：
  - `status`：枚举（`READY`、`DEGRADED`、`FAILED`）。
  - `uptimeSeconds`：数值，服务持续运行时间。
  - `activeRequests`：整数，当前执行中的命令数。
  - `lastWhitelistReloadedAt`：时间戳，最近一次白名单加载时间。
  - `errors`：数组，列出最近的关键错误信息。
- **校验规则**：
  - `status` 必须根据内部自检逻辑生成，不能由外部直接覆盖。
  - `errors` 列表最大长度应受限（例如 10 项），避免输出过长。
