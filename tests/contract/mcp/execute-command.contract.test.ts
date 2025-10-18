import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import type { CommandExecutionRequest, CommandWhitelistEntry } from "@src/core/domain/command-models";
import type { CommandExecutionResult } from "@src/core/execution/types";
import { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import type { WhitelistGuard } from "@src/core/execution/WhitelistGuard";
import { McpHttpServer } from "@src/cli/McpHttpServer";

describe("POST /mcp/commands/execute", () => {
  it("accepts a whitelisted command and returns a stream endpoint", async () => {
    const requestId = randomUUID();

    const whitelistEntry: CommandWhitelistEntry = {
      id: "check-disk-usage",
      executable: "echo",
      argumentsTemplate: ["hello"],
      enabled: true
    };

    const executionRequest: CommandExecutionRequest = {
      requestId,
      commandId: whitelistEntry.id,
      resolvedArguments: ["hello"],
      requestedAt: new Date().toISOString(),
      requestedBy: "contract-test",
      timeoutSeconds: 30
    };

    const whitelistGuard: Pick<WhitelistGuard, "authorizeExecution"> = {
      authorizeExecution: vi.fn().mockResolvedValue({
        entry: whitelistEntry,
        request: executionRequest
      })
    };

    const commandExecutor = {
      execute: vi.fn().mockResolvedValue({
        requestId,
        status: "SUCCEEDED",
        stdoutChunks: ["hello"],
        stderrChunks: [],
        exitCode: 0,
        finishedAt: new Date().toISOString(),
        auditReference: "audit-1"
      } satisfies CommandExecutionResult)
    };

    const statusTracker = new ExecutionStatusTracker();

    const auditWriter = {
      append: vi.fn().mockResolvedValue({ record: "", logFilePath: "/tmp/log" }),
      flush: vi.fn().mockResolvedValue(undefined)
    };

    const server = new McpHttpServer({
      whitelistGuard: whitelistGuard as WhitelistGuard,
      commandExecutor: commandExecutor as unknown as {
        execute: (authorized: { entry: CommandWhitelistEntry; request: CommandExecutionRequest }) => Promise<CommandExecutionResult>;
      },
      statusTracker,
      whitelistRepository: {
        reload: vi.fn(),
        getChecksum: vi.fn().mockReturnValue("checksum")
      },
      createAuditTrailWriter: () => auditWriter
    });

    const app = server.app();

    const response = await request(app)
      .post("/mcp/commands/execute")
      .send({
        commandId: "check-disk-usage",
        arguments: ["hello"],
        requestedBy: "contract-test"
      })
      .expect(200);

    expect(response.body.requestId).toBe(requestId);
    expect(typeof response.body.streamEndpoint).toBe("string");
    expect(response.body.streamEndpoint).toContain(requestId);

    expect(whitelistGuard.authorizeExecution).toHaveBeenCalled();
    expect(commandExecutor.execute).toHaveBeenCalled();
  });
});
