import { watch, type FSWatcher } from "node:fs";

import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";
import { isMcpError, createMcpError } from "@src/core/errors/mcp-error";

export type WhitelistWatcherOptions = {
  repository: {
    load: () => Promise<WhitelistSnapshot>;
    reload: () => Promise<WhitelistSnapshot>;
  };
  filePath: string;
  debounceMs?: number;
  onReload?: (snapshot: WhitelistSnapshot) => void;
  onReloadFailure?: (error: Error) => void;
};

const DEFAULT_DEBOUNCE_MS = 150;

export class WhitelistWatcher {
  private readonly repository: WhitelistWatcherOptions["repository"];

  private readonly filePath: string;

  private readonly debounceMs: number;

  private readonly onReload?: (snapshot: WhitelistSnapshot) => void;

  private readonly onReloadFailure?: (error: Error) => void;

  private currentSnapshot: WhitelistSnapshot | undefined;

  private watcher: FSWatcher | undefined;

  private pendingTimer: NodeJS.Timeout | undefined;

  private reloading = false;

  constructor(options: WhitelistWatcherOptions) {
    this.repository = options.repository;
    this.filePath = options.filePath;
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.onReload = options.onReload;
    this.onReloadFailure = options.onReloadFailure;
  }

  public async start(): Promise<void> {
    if (this.watcher) {
      return;
    }
    await this.ensureInitialSnapshot();
    this.watcher = watch(this.filePath, () => {
      this.scheduleReload();
    });
  }

  public async stop(): Promise<void> {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = undefined;
    }
    if (this.watcher) {
      await new Promise((resolve) => this.watcher?.close(resolve));
      this.watcher = undefined;
    }
  }

  public async reload(): Promise<WhitelistSnapshot> {
    try {
      const snapshot = await this.repository.reload();
      this.currentSnapshot = snapshot;
      this.onReload?.(snapshot);
      return snapshot;
    } catch (error) {
      this.handleFailure(error);
      throw error;
    }
  }

  public getSnapshot(): WhitelistSnapshot | undefined {
    return this.currentSnapshot;
  }

  private scheduleReload(): void {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
    }
    this.pendingTimer = setTimeout(() => {
      this.performReload();
    }, this.debounceMs);
  }

  private async performReload(): Promise<void> {
    if (this.reloading) {
      this.scheduleReload();
      return;
    }
    this.reloading = true;
    try {
      await this.reload();
    } catch {
      // Failure handled in reload
    } finally {
      this.reloading = false;
    }
  }

  private async ensureInitialSnapshot(): Promise<void> {
    if (this.currentSnapshot) {
      return;
    }
    try {
      this.currentSnapshot = await this.repository.load();
    } catch (error) {
      throw createMcpError("WHITELIST_LOAD_FAILED", {
        reason: error instanceof Error ? error.message : "Unknown error"
      });
    }
  }

  private handleFailure(error: unknown): void {
    const normalizedError = error instanceof Error ? error : new Error(String(error));
    if (!isMcpError(normalizedError)) {
      this.onReloadFailure?.(normalizedError);
      return;
    }
    this.onReloadFailure?.(normalizedError);
  }
}
