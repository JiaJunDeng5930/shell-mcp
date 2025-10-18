import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";

import type {
  CommandExecutionRequest,
  CommandExecutionResult,
  CommandWhitelistEntry
} from "@src/core/domain/command-models";
import { createMcpError } from "@src/core/errors/mcp-error";
import type { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import type {
  CommandExecutionHandlers,
  CommandExecutionEvent,
  CommandExecutionEventChannel
} from "@src/core/execution/types";
import type { AuthorizedExecution as AuthorizedExecutionContext } from "@src/core/execution/WhitelistGuard";
import type { AuditTrailWriter, AuditTrailWriteResult } from "@src/logging/AuditTrailWriter";
import type { AuditTrailEntry, AuditTrailOutcome } from "@src/core/domain/system-models";

export type AuthorizedExecution = AuthorizedExecutionContext;

export type CommandExecutorDependencies = {
  statusTracker: ExecutionStatusTracker;
  createAuditTrailWriter: () => AuditTrailWriter;
  spawn?: typeof spawn;
  clock?: () => Date;
  gracefulKillTimeoutMs?: number;
};

export class CommandExecutor {
  private readonly spawnFn: typeof spawn;

  private readonly clock: () => Date;

  private readonly gracefulKillTimeoutMs: number;

  constructor(private readonly dependencies: CommandExecutorDependencies) {
    this.spawnFn = dependencies.spawn ?? spawn;
    this.clock = dependencies.clock ?? (() => new Date());
    this.gracefulKillTimeoutMs = dependencies.gracefulKillTimeoutMs ?? 2_000;
  }

  public async execute(
    authorized: AuthorizedExecution,
    handlers: CommandExecutionHandlers = {}
  ): Promise<CommandExecutionResult> {
    const { entry, request } = authorized;

    this.dependencies.statusTracker.initialize(request);
    const startedAt = this.clock();
    this.dependencies.statusTracker.markRunning(request.requestId, startedAt);

    const auditWriter = this.dependencies.createAuditTrailWriter();

    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    let sequence = 0;

    const emit = (channel: CommandExecutionEventChannel, payload: string) => {
      const event: CommandExecutionEvent = {
        requestId: request.requestId,
        sequence: sequence,
        channel,
        payload
      };
      sequence += 1;
      handlers.onEvent?.(event);
    };

    emit("status", "RUNNING");

    let child: ChildProcessWithoutNullStreams;
    try {
      child = this.spawnProcess(entry, request);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      const finishedAt = this.clock();
      const auditReference = await this.recordAudit(
        auditWriter,
        entry,
        request,
        "FAILED",
        finishedAt.getTime() - startedAt.getTime(),
        failure
      );

      const earlyFailureResult: CommandExecutionResult = {
        requestId: request.requestId,
        status: "FAILED",
        stdoutChunks,
        stderrChunks,
        exitCode: -1,
        finishedAt: finishedAt.toISOString(),
        auditReference,
        timeoutThresholdSeconds: undefined,
        rejectionReason: undefined
      };

      this.dependencies.statusTracker.markCompleted(earlyFailureResult);
      emit("status", "FAILED");

      throw createMcpError("COMMAND_EXECUTION_FAILED", {
        commandId: entry.id,
        reason: failure.message,
        metadata: { stage: "spawn" }
      });
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk: string) => {
      stdoutChunks.push(chunk);
      emit("stdout", chunk);
    });

    child.stderr.on("data", (chunk: string) => {
      stderrChunks.push(chunk);
      emit("stderr", chunk);
    });

    let timeoutTriggered = false;
    const timeoutHandle = setTimeout(() => {
      timeoutTriggered = true;
      emit("status", "TIMEOUT");
      child.kill("SIGTERM");
    }, request.timeoutSeconds * 1000);
    if (typeof timeoutHandle.unref === "function") {
      timeoutHandle.unref();
    }

    let spawnError: Error | undefined;
    child.on("error", (error) => {
      spawnError = error instanceof Error ? error : new Error(String(error));
    });

    const [exitCode, signal] = (await once(child, "close")) as [number | null, NodeJS.Signals | null];

    clearTimeout(timeoutHandle);

    if (timeoutTriggered && signal === null) {
      child.kill("SIGKILL");
      await sleep(this.gracefulKillTimeoutMs);
    }

    const finishedAt = this.clock();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    const status = this.deriveStatus({ exitCode, spawnError, timedOut: timeoutTriggered });
    const normalizedExitCode = typeof exitCode === "number" ? exitCode : timeoutTriggered ? -1 : -1;

    const auditReference = await this.recordAudit(
      auditWriter,
      entry,
      request,
      status,
      durationMs,
      spawnError
    );

    const result: CommandExecutionResult = {
      requestId: request.requestId,
      status,
      stdoutChunks,
      stderrChunks,
      exitCode: normalizedExitCode,
      finishedAt: finishedAt.toISOString(),
      auditReference,
      timeoutThresholdSeconds: timeoutTriggered ? request.timeoutSeconds : undefined,
      rejectionReason: undefined
    };

    this.dependencies.statusTracker.markCompleted(result);
    emit("status", status);

    if (spawnError && status === "FAILED") {
      throw createMcpError("COMMAND_EXECUTION_FAILED", {
        commandId: entry.id,
        exitCode: normalizedExitCode,
        reason: spawnError.message,
        metadata: { signal }
      });
    }

    return result;
  }

  private spawnProcess(
    entry: CommandWhitelistEntry,
    request: CommandExecutionRequest
  ): ChildProcessWithoutNullStreams {
    const child = this.spawnFn(entry.executable, request.resolvedArguments, {
      cwd: entry.workingDirectory ?? process.cwd(),
      env: {
        ...process.env,
        MCP_REQUEST_ID: request.requestId
      },
      stdio: ["ignore", "pipe", "pipe"],
      shell: false
    });

    if (!child.stdout || !child.stderr) {
      throw new Error("Child process missing stdout or stderr stream");
    }

    return child as ChildProcessWithoutNullStreams;
  }

  private deriveStatus({
    exitCode,
    spawnError,
    timedOut
  }: {
    exitCode: number | null;
    spawnError?: Error;
    timedOut: boolean;
  }): CommandExecutionResult["status"] {
    if (timedOut) {
      return "TIMEOUT";
    }
    if (spawnError) {
      return "FAILED";
    }
    if (exitCode === 0) {
      return "SUCCEEDED";
    }
    return "FAILED";
  }

  private async recordAudit(
    writer: AuditTrailWriter,
    entry: CommandWhitelistEntry,
    request: CommandExecutionRequest,
    outcome: AuditTrailOutcome,
    durationMs: number,
    spawnError?: Error
  ): Promise<string> {
    const occurredAt = this.clock();
    const auditEntry: AuditTrailEntry = {
      id: composeAuditEntryId(occurredAt, request.requestId),
      requestId: request.requestId,
      commandSignature: buildCommandSignature(entry, request.resolvedArguments),
      requestedBy: request.requestedBy,
      outcome,
      durationMs,
      notes: spawnError ? spawnError.message : undefined
    };

    const { logFilePath, record }: AuditTrailWriteResult = await writer.append(auditEntry);
    await writer.flush();

    return logFilePath ?? record;
  }
}

function buildCommandSignature(entry: CommandWhitelistEntry, resolvedArguments: string[]): string {
  const argumentSection = resolvedArguments.map((argument) => JSON.stringify(argument)).join(" ");
  return [entry.executable, argumentSection].filter(Boolean).join(" ");
}

function composeAuditEntryId(occurredAt: Date, requestId: string): string {
  const timestamp = occurredAt.toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
  return `${timestamp}-${requestId}`;
}

async function sleep(durationMs: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, durationMs));
}
