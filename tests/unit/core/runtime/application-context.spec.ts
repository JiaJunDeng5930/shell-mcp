import { describe, expect, it, vi } from "vitest";

import { CommandExecutionResult } from "@src/core/domain/command-models";
import { ApplicationContext } from "@src/core/runtime/ApplicationContext";
import { WhitelistRepository } from "@src/config/WhitelistRepository";
import type { AuditTrailWriter } from "@src/logging/AuditTrailWriter";

class TestAuditTrailWriter implements AuditTrailWriter {
  public async append() {
    return { record: "", logFilePath: "/tmp" };
  }

  public async flush() {}
}

class TestCommandExecutor {
  public async execute() {
    return {
      status: "SUCCEEDED"
    } satisfies Pick<CommandExecutionResult, "status">;
  }
}

describe("ApplicationContext", () => {
  it("lazily instantiates whitelist repository", async () => {
    const createWhitelistRepositorySpy = vi.fn();
    const context = new ApplicationContext({
      whitelistFilePath: "/tmp/whitelist.json5",
      auditLogDirectory: "/var/log/mcp",
      createAuditTrailWriter: () => new TestAuditTrailWriter(),
      createWhitelistRepository: (filePath) => {
        createWhitelistRepositorySpy(filePath);
        return new WhitelistRepository(filePath);
      },
      createCommandExecutor: ({ whitelistRepository }) => {
        expect(whitelistRepository).toBeDefined();
        return new TestCommandExecutor();
      }
    });

    const firstRepository = context.getWhitelistRepository();
    const secondRepository = context.getWhitelistRepository();

    expect(firstRepository).toBe(secondRepository);
    expect(createWhitelistRepositorySpy).toHaveBeenCalledTimes(1);
  });

  it("creates audit trail writer per request", () => {
    const context = new ApplicationContext({
      whitelistFilePath: "/tmp/whitelist.json5",
      auditLogDirectory: "/var/log/mcp",
      createAuditTrailWriter: () => new TestAuditTrailWriter(),
      createWhitelistRepository: (filePath) => new WhitelistRepository(filePath),
      createCommandExecutor: () => new TestCommandExecutor()
    });

    const writerOne = context.createAuditTrailWriter();
    const writerTwo = context.createAuditTrailWriter();

    expect(writerOne).not.toBe(writerTwo);
  });

  it("returns singleton command executor", () => {
    const executorFactory = vi.fn(() => new TestCommandExecutor());

    const context = new ApplicationContext({
      whitelistFilePath: "/tmp/whitelist.json5",
      auditLogDirectory: "/var/log/mcp",
      createAuditTrailWriter: () => new TestAuditTrailWriter(),
      createWhitelistRepository: (filePath) => new WhitelistRepository(filePath),
      createCommandExecutor: executorFactory
    });

    const executorA = context.getCommandExecutor();
    const executorB = context.getCommandExecutor();

    expect(executorA).toBe(executorB);
    expect(executorFactory).toHaveBeenCalledTimes(1);
  });

  it("disposes singletons when closed", () => {
    const context = new ApplicationContext({
      whitelistFilePath: "/tmp/whitelist.json5",
      auditLogDirectory: "/var/log/mcp",
      createAuditTrailWriter: () => new TestAuditTrailWriter(),
      createWhitelistRepository: (filePath) => new WhitelistRepository(filePath),
      createCommandExecutor: () => new TestCommandExecutor()
    });

    const repositoryBeforeDispose = context.getWhitelistRepository();
    const executorBeforeDispose = context.getCommandExecutor();

    context.dispose();

    expect(context.getWhitelistRepository()).not.toBe(repositoryBeforeDispose);
    expect(context.getCommandExecutor()).not.toBe(executorBeforeDispose);
  });
});
