import { WhitelistRepository } from "@src/config/WhitelistRepository";
import { WhitelistWatcher } from "@src/config/WhitelistWatcher";
import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";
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
  createWhitelistWatcher?: (dependencies: WhitelistWatcherFactoryDependencies) => WhitelistWatcher;
};

export type AuditTrailWriterFactoryDependencies = {
  auditLogDirectory: string;
};

export type CommandExecutorDependencies = {
  whitelistRepository: WhitelistRepository;
  createAuditTrailWriter: () => AuditTrailWriter;
};

export type WhitelistWatcherFactoryDependencies = {
  repository: WhitelistRepository;
  filePath: string;
  onReload: (snapshot: WhitelistSnapshot) => void;
};

export class ApplicationContext<TExecutor = CommandExecutor> {
  private whitelistRepositoryInstance: WhitelistRepository | undefined;

  private commandExecutorInstance: TExecutor | undefined;

  private whitelistWatcherInstance: WhitelistWatcher | undefined;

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

  public getWhitelistWatcher(): WhitelistWatcher {
    if (!this.whitelistWatcherInstance) {
      const factory = this.options.createWhitelistWatcher ?? defaultWhitelistWatcherFactory;
      this.whitelistWatcherInstance = factory({
        repository: this.getWhitelistRepository(),
        filePath: this.options.whitelistFilePath,
        onReload: () => this.handleWhitelistReload()
      });
    }
    return this.whitelistWatcherInstance;
  }

  public dispose(): void {
    this.commandExecutorInstance = undefined;
    this.whitelistRepositoryInstance = undefined;
    if (this.whitelistWatcherInstance) {
      void this.whitelistWatcherInstance.stop?.();
      this.whitelistWatcherInstance = undefined;
    }
  }

  private handleWhitelistReload(): void {
    this.commandExecutorInstance = undefined;
  }
}

function defaultWhitelistRepositoryFactory(filePath: string): WhitelistRepository {
  return new WhitelistRepository(filePath);
}

function defaultWhitelistWatcherFactory(
  dependencies: WhitelistWatcherFactoryDependencies
): WhitelistWatcher {
  return new WhitelistWatcher({
    repository: dependencies.repository,
    filePath: dependencies.filePath,
    onReload: dependencies.onReload
  });
}
