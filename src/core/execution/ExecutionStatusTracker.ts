import type {
  CommandExecutionRequest,
  CommandExecutionResult
} from "@src/core/domain/command-models";

export type ExecutionStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "REJECTED" | "TIMEOUT";

export type ExecutionStatusRecord = {
  requestId: string;
  status: ExecutionStatus;
  exitCode?: number | null;
  startedAt?: string | null;
  finishedAt?: string | null;
};

type InternalRecord = ExecutionStatusRecord & {
  queuedAt?: string | null;
};

export class ExecutionStatusTracker {
  private readonly records = new Map<string, InternalRecord>();

  public initialize(request: CommandExecutionRequest): void {
    if (!this.records.has(request.requestId)) {
      this.records.set(request.requestId, {
        requestId: request.requestId,
        status: "QUEUED",
        exitCode: null,
        startedAt: null,
        finishedAt: null,
        queuedAt: request.requestedAt
      });
    }
  }

  public markRunning(requestId: string, startedAt: Date): void {
    const record = this.ensureRecord(requestId);
    record.status = "RUNNING";
    record.startedAt = startedAt.toISOString();
    this.records.set(requestId, record);
  }

  public markCompleted(result: CommandExecutionResult): void {
    const record = this.ensureRecord(result.requestId);
    record.status = result.status as ExecutionStatus;
    record.exitCode = typeof result.exitCode === "number" ? result.exitCode : null;
    record.finishedAt = result.finishedAt;
    this.records.set(result.requestId, record);
  }

  public get(requestId: string): ExecutionStatusRecord | undefined {
    const record = this.records.get(requestId);
    if (!record) {
      return undefined;
    }
    return {
      requestId: record.requestId,
      status: record.status,
      exitCode: record.exitCode,
      startedAt: record.startedAt ?? null,
      finishedAt: record.finishedAt ?? null
    };
  }

  public getActiveRequestCount(): number {
    let active = 0;
    for (const record of this.records.values()) {
      if (record.status === "RUNNING") {
        active += 1;
      }
    }
    return active;
  }

  private ensureRecord(requestId: string): InternalRecord {
    const existing = this.records.get(requestId);
    if (existing) {
      return existing;
    }
    const record: InternalRecord = {
      requestId,
      status: "QUEUED",
      exitCode: null,
      startedAt: null,
      finishedAt: null
    };
    this.records.set(requestId, record);
    return record;
  }
}
