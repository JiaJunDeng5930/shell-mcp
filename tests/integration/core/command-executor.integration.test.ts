import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { CommandExecutionRequest, CommandWhitelistEntry } from "@src/core/domain/command-models";
import type { AuditTrailWriter } from "@src/logging/AuditTrailWriter";
import { CommandExecutor } from "@src/core/execution/CommandExecutor";
import { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";

type AuthorizedExecution = {
  entry: CommandWhitelistEntry;
  request: CommandExecutionRequest;
};

describe("CommandExecutor", () => {
  it("streams stdout and stderr while tracking status", async () => {
    const tracker = new ExecutionStatusTracker();
    const writer: AuditTrailWriter = {
      append: vi.fn().mockResolvedValue({
        record: "",
        logFilePath: "/tmp/fake.log"
      }),
      flush: vi.fn().mockResolvedValue(undefined)
    };

    const executor = new CommandExecutor({
      statusTracker: tracker,
      createAuditTrailWriter: () => writer
    });

    const entry: CommandWhitelistEntry = {
      id: "print-hello",
      executable: process.execPath,
      argumentsTemplate: ["-e", "console.log('hello'); console.error('warn')"],
      enabled: true
    };

    const request: CommandExecutionRequest = {
      requestId: randomUUID(),
      commandId: entry.id,
      resolvedArguments: ["-e", "console.log('hello'); console.error('warn')"],
      requestedAt: new Date().toISOString(),
      requestedBy: "integration-test",
      timeoutSeconds: 5
    };

    const authorized: AuthorizedExecution = { entry, request };

    const events: Array<{ channel: string; payload: string }> = [];

    const result = await executor.execute(authorized, {
      onEvent: (event) => events.push({ channel: event.channel, payload: event.payload })
    });

    expect(result.status).toBe("SUCCEEDED");
    expect(result.exitCode).toBe(0);
    expect(events.some((event) => event.channel === "stdout" && event.payload.includes("hello"))).toBe(true);
    expect(events.some((event) => event.channel === "stderr" && event.payload.includes("warn"))).toBe(true);

    const statusSnapshot = tracker.get(request.requestId);
    expect(statusSnapshot?.status).toBe("SUCCEEDED");
    expect(writer.append).toHaveBeenCalled();
  });
});
