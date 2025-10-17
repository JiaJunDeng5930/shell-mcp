import { describe, expect, it } from "vitest";

import {
  CommandExecutionRequest,
  CommandExecutionResult,
  CommandWhitelistEntry,
  validateCommandExecutionRequest,
  validateCommandExecutionResult,
  validateCommandWhitelistEntry
} from "@src/core/domain/command-models";

describe("CommandWhitelistEntry validation", () => {
  const validEntry: CommandWhitelistEntry = {
    id: "check-disk-usage",
    executable: "df",
    argumentsTemplate: ["-h", "--target", "{{mount}}"],
    parameterConstraints: {
      mount: {
        allowedValues: ["/", "/data"],
        description: "Mount point to inspect"
      }
    },
    workingDirectory: "/",
    enabled: true
  };

  it("passes when entry is well formed", () => {
    const outcome = validateCommandWhitelistEntry(validEntry);
    expect(outcome).toHaveLength(0);
  });

  it("fails when id is not kebab case English words", () => {
    const outcome = validateCommandWhitelistEntry({
      ...validEntry,
      id: "check_disk"
    });

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "id"
      })
    );
  });

  it("fails when executable contains path separators", () => {
    const outcome = validateCommandWhitelistEntry({
      ...validEntry,
      executable: "../df"
    });

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "executable"
      })
    );
  });

  it("fails when arguments template is empty", () => {
    const outcome = validateCommandWhitelistEntry({
      ...validEntry,
      argumentsTemplate: []
    });

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "argumentsTemplate"
      })
    );
  });

  it("fails when parameter constraints do not cover all placeholders", () => {
    const outcome = validateCommandWhitelistEntry({
      ...validEntry,
      parameterConstraints: {}
    });

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "parameterConstraints"
      })
    );
  });
});

describe("CommandExecutionRequest validation", () => {
  const validRequest: CommandExecutionRequest = {
    requestId: "5a924c3b-0adc-420f-8ea4-17972b32b83e",
    commandId: "check-disk-usage",
    resolvedArguments: ["-h", "--target", "/"],
    requestedAt: new Date("2025-10-17T10:00:00Z").toISOString(),
    requestedBy: "duty-engineer",
    timeoutSeconds: 45
  };

  it("passes when request is valid", () => {
    const outcome = validateCommandExecutionRequest(validRequest, {
      commandId: validRequest.commandId,
      timeoutLimitSeconds: 300,
      minimumTimeoutSeconds: 5
    });
    expect(outcome).toHaveLength(0);
  });

  it("fails when timeout exceeds allowed range", () => {
    const outcome = validateCommandExecutionRequest(
      { ...validRequest, timeoutSeconds: 301 },
      {
        commandId: validRequest.commandId,
        timeoutLimitSeconds: 300,
        minimumTimeoutSeconds: 5
      }
    );

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "timeoutSeconds"
      })
    );
  });

  it("fails when resolved arguments list is empty", () => {
    const outcome = validateCommandExecutionRequest(
      { ...validRequest, resolvedArguments: [] },
      {
        commandId: validRequest.commandId,
        timeoutLimitSeconds: 300,
        minimumTimeoutSeconds: 5
      }
    );

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "resolvedArguments"
      })
    );
  });
});

describe("CommandExecutionResult validation", () => {
  const validResult: CommandExecutionResult = {
    requestId: "5a924c3b-0adc-420f-8ea4-17972b32b83e",
    status: "SUCCEEDED",
    stdoutChunks: ["Filesystem", "Use%"],
    stderrChunks: [],
    exitCode: 0,
    finishedAt: new Date("2025-10-17T10:01:00Z").toISOString(),
    auditReference: "20251017T100100Z-1234"
  };

  it("passes when result is consistent", () => {
    const outcome = validateCommandExecutionResult(validResult, {
      outputLimitBytes: 1024 * 1024
    });
    expect(outcome).toHaveLength(0);
  });

  it("fails when rejected result contains exit code", () => {
    const outcome = validateCommandExecutionResult(
      {
        ...validResult,
        status: "REJECTED",
        exitCode: 1
      },
      { outputLimitBytes: 1024 * 1024 }
    );

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "exitCode"
      })
    );
  });

  it("fails when combined output exceeds configured limit", () => {
    const outcome = validateCommandExecutionResult(
      {
        ...validResult,
        stdoutChunks: ["x".repeat(600_000)],
        stderrChunks: ["x".repeat(600_000)]
      },
      { outputLimitBytes: 1_000_000 }
    );

    expect(outcome).toContainEqual(
      expect.objectContaining({
        field: "stdoutChunks"
      })
    );
  });
});
