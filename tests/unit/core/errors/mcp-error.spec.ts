import { describe, expect, it } from "vitest";

import {
  McpErrorCode,
  createMcpError,
  isMcpError,
  serializeMcpError
} from "@src/core/errors/mcp-error";

describe("MCP error creation", () => {
  it("formats message using context placeholders", () => {
    const error = createMcpError("WHITELIST_ENTRY_MISSING", {
      entryId: "check-disk-usage"
    });

    expect(error.message).toBe("Whitelist entry 'check-disk-usage' is not present");
    expect(error.code).toBe("WHITELIST_ENTRY_MISSING");
  });

  it("includes metadata when provided", () => {
    const error = createMcpError("COMMAND_REJECTED", {
      commandId: "check-disk-usage",
      reason: "Command disabled",
      metadata: { enabled: false }
    });

    expect(error.metadata).toEqual({ enabled: false });
  });
});

describe("MCP error serialization", () => {
  it("produces consistent payload", () => {
    const error = createMcpError("COMMAND_TIMEOUT", {
      commandId: "collect-logs",
      timeoutSeconds: 60
    });

    const payload = serializeMcpError(error);

    expect(payload).toMatchObject({
      code: "COMMAND_TIMEOUT" satisfies McpErrorCode,
      message: "Command 'collect-logs' exceeded timeout threshold (60s)",
      details: {
        commandId: "collect-logs",
        timeoutSeconds: 60
      }
    });
  });
});

describe("MCP error type guard", () => {
  it("returns true only for MCP errors", () => {
    const mcpError = createMcpError("INTERNAL_FAILURE", { reason: "panic" });
    const regularError = new Error("boom");

    expect(isMcpError(mcpError)).toBe(true);
    expect(isMcpError(regularError)).toBe(false);
  });
});
