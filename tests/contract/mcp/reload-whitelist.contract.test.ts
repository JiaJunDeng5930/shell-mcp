import { randomUUID } from "node:crypto";

import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";
import type { CommandWhitelistEntry } from "@src/core/domain/command-models";
import { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import { McpHttpServer } from "@src/cli/McpHttpServer";

const sampleEntry: CommandWhitelistEntry = {
  id: "check-memory",
  executable: "free",
  argumentsTemplate: ["-h"],
  enabled: true
};

describe("POST /mcp/whitelist/reload", () => {
  it("reloads whitelist and returns checksum", async () => {
    const snapshot: WhitelistSnapshot = {
      entries: [sampleEntry],
      entriesById: new Map([[sampleEntry.id, sampleEntry]]),
      checksum: "abc123",
      loadedAt: new Date()
    };

    const whitelistRepository = {
      reload: vi.fn().mockResolvedValue(snapshot),
      getChecksum: vi.fn().mockReturnValue(snapshot.checksum)
    };

    const auditWriter = {
      append: vi.fn().mockResolvedValue({ record: "", logFilePath: "/tmp/log" }),
      flush: vi.fn().mockResolvedValue(undefined)
    };

    const server = new McpHttpServer({
      whitelistGuard: {
        authorizeExecution: vi.fn()
      } as any,
      commandExecutor: {
        execute: vi.fn()
      } as any,
      statusTracker: new ExecutionStatusTracker(),
      whitelistRepository,
      createAuditTrailWriter: () => auditWriter
    });

    const app = server.app();

    const response = await request(app)
      .post("/mcp/whitelist/reload")
      .send({
        correlationId: randomUUID()
      })
      .expect(200);

    expect(response.body.checksum).toBe("abc123");
    expect(response.body.activeEntries).toBe(1);
    expect(whitelistRepository.reload).toHaveBeenCalled();
    expect(auditWriter.append).toHaveBeenCalled();
  });
});
