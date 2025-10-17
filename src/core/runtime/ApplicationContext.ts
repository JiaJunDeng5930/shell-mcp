import { WhitelistRepository } from "@src/config/WhitelistRepository";
import type { CommandExecutionResult } from "@src/core/domain/command-models";
import type { AuditTrailWriter } from "@src/logging/AuditTrailWriter";

export type CommandExecutor = {
  execute: (...args: unknown[]) => Promise<CommandExecutionResult> | Promise<unknown>;
};

export type ApplicationContextOptions<TExecutor> = {
  whitelistFilePath: string;
  auditLogDirectory: string;
  createAuditTrailWriter: (dependencies: AuditTrailWriterFactoryDependencies) => AuditTrailWriter;
  createCommandExecutor: (dependencies: CommandExecutorDependencies) => TExecutor;
  createWhitelistRepository?: (whitelistFilePath: string) => WhitelistRepository;
};

export type AuditTrailWriterFactoryDependencies = {
  auditLogDirectory: string;
};

export type CommandExecutorDependencies = {
  whitelistRepository: WhitelistRepository;
  createAuditTrailWriter: () => AuditTrailWriter;
};

export class ApplicationContext<TExecutor = CommandExecutor> {
  private whitelistRepositoryInstance: WhitelistRepository | undefined;

  private commandExecutorInstance: TExecutor | undefined;

  constructor(private readonly options: ApplicationContextOptions<TExecutor>) {}

  public getWhitelistRepository(): WhitelistRepository {
    if (!this.whitelistRepositoryInstance) {
      const factory = this.options.createWhitelistRepository ?? defaultWhitelistRepositoryFactory;
      this.whitelistRepositoryInstance = factory(this.options.whitelistFilePath);
    }
    return this.whitelistRepositoryInstance;
  }

  public createAuditTrailWriter(): AuditTrailWriter {
    return this.options.createAuditTrailWriter({
      auditLogDirectory: this.options.auditLogDirectory
    });
  }

  public getCommandExecutor(): TExecutor {
    if (!this.commandExecutorInstance) {
      this.commandExecutorInstance = this.options.createCommandExecutor({
        whitelistRepository: this.getWhitelistRepository(),
        createAuditTrailWriter: () => this.createAuditTrailWriter()
      });
    }
    return this.commandExecutorInstance;
  }

  public dispose(): void {
    this.commandExecutorInstance = undefined;
    this.whitelistRepositoryInstance = undefined;
  }
}

function defaultWhitelistRepositoryFactory(filePath: string): WhitelistRepository {
  return new WhitelistRepository(filePath);
}
