import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { CommandWhitelistEntry, CommandExecutionRequest } from "@src/core/domain/command-models";
import type { AuditTrailWriter } from "@src/logging/AuditTrailWriter";
import { CommandExecutor } from "@src/core/execution/CommandExecutor";
import { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";

type AuthorizedExecution = {
  entry: CommandWhitelistEntry;
  request: CommandExecutionRequest;
};

function buildAuthorizedExecution(label: string, delayMs: number): AuthorizedExecution {
  const entry: CommandWhitelistEntry = {
    id: `${label}-command`,
    executable: process.execPath,
    argumentsTemplate: [
      "-e",
      `
        console.log(${JSON.stringify(`${label}-start`)});
        setTimeout(() => {
          console.log(${JSON.stringify(`${label}-done`)});
        }, ${delayMs});
      `
    ],
    enabled: true
  };

  const request: CommandExecutionRequest = {
    requestId: randomUUID(),
    commandId: entry.id,
    resolvedArguments: [...entry.argumentsTemplate],
    requestedAt: new Date().toISOString(),
    requestedBy: `integration-${label}`,
    timeoutSeconds: Math.ceil(delayMs / 1000) + 2
  };

  return { entry, request };
}

describe("CommandExecutor concurrency", () => {
  it("并发执行多条命令时隔离输出与状态", async () => {
    const tracker = new ExecutionStatusTracker();
    const writer: AuditTrailWriter = {
      append: vi.fn().mockResolvedValue({ record: "", logFilePath: "/tmp/audit.log" }),
      flush: vi.fn().mockResolvedValue(undefined)
    };

    const executor = new CommandExecutor({
      statusTracker: tracker,
      createAuditTrailWriter: () => writer
    });

    const firstExecution = buildAuthorizedExecution("alpha", 120);
    const secondExecution = buildAuthorizedExecution("bravo", 150);

    const labelByRequest = new Map<string, string>([
      [firstExecution.request.requestId, "alpha"],
      [secondExecution.request.requestId, "bravo"]
    ]);

    const stdoutByRequest = new Map<string, string[]>();
    const statusOrder: Array<{ requestId: string; status: string; active: number }> = [];

    const handleEvent = (event: { requestId: string; channel: string; payload: string }) => {
      if (!stdoutByRequest.has(event.requestId)) {
        stdoutByRequest.set(event.requestId, []);
      }
      if (event.channel === "stdout") {
        stdoutByRequest.get(event.requestId)?.push(event.payload);
      }
      if (event.channel === "status") {
        statusOrder.push({
          requestId: event.requestId,
          status: event.payload,
          active: tracker.getActiveRequestCount()
        });
      }
    };

    const startedAt = Date.now();
    const [firstResult, secondResult] = await Promise.all([
      executor.execute(firstExecution, { onEvent: handleEvent }),
      executor.execute(secondExecution, { onEvent: handleEvent })
    ]);
    const totalDuration = Date.now() - startedAt;

    expect(totalDuration).toBeLessThan(260);

    expect(firstResult.status).toBe("SUCCEEDED");
    expect(secondResult.status).toBe("SUCCEEDED");

    const alphaStdout = stdoutByRequest.get(firstExecution.request.requestId) ?? [];
    const bravoStdout = stdoutByRequest.get(secondExecution.request.requestId) ?? [];

    expect(alphaStdout.join("")).toContain("alpha-start");
    expect(alphaStdout.join("")).toContain("alpha-done");
    expect(bravoStdout.join("")).toContain("bravo-start");
    expect(bravoStdout.join("")).toContain("bravo-done");
    expect(alphaStdout.every((chunk) => !chunk.includes("bravo"))).toBe(true);
    expect(bravoStdout.every((chunk) => !chunk.includes("alpha"))).toBe(true);

    expect(tracker.get(firstExecution.request.requestId)?.status).toBe("SUCCEEDED");
    expect(tracker.get(secondExecution.request.requestId)?.status).toBe("SUCCEEDED");

    const runningSnapshots = statusOrder.filter((item) => item.status === "RUNNING");
    expect(runningSnapshots).toHaveLength(2);
    expect(runningSnapshots.some((item) => item.active >= 2)).toBe(true);
  });
});
