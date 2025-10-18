import { promises as fs } from "node:fs";
import path from "node:path";

import type { AuditTrailEntry } from "@src/core/domain/system-models";
import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";
import {
  type AuditTrailWriteResult,
  type AuditTrailWriter,
  deriveAuditLogFilePath,
  formatAuditTrailEntry
} from "@src/logging/AuditTrailWriter";

export type FileAuditTrailWriterOptions = {
  baseDirectory: string;
  maxFileSizeBytes?: number;
};

const DEFAULT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

export class FileAuditTrailWriter implements AuditTrailWriter {
  public readonly baseDirectory: string;

  private readonly maxFileSizeBytes: number;

  constructor(options: FileAuditTrailWriterOptions) {
    this.baseDirectory = options.baseDirectory;
    this.maxFileSizeBytes = options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
  }

  public async append(entry: AuditTrailEntry): Promise<AuditTrailWriteResult> {
    const occurredAt = new Date();
    const targetPath = await this.resolveLogFilePath(entry, occurredAt);
    const serialized = formatAuditTrailEntry({ ...entry, logFilePath: targetPath });

    await fs.appendFile(targetPath, serialized, "utf8");

    return {
      record: serialized,
      logFilePath: targetPath
    };
  }

  public async flush(): Promise<void> {
    // No buffered state; writes are applied immediately.
  }

  private async resolveLogFilePath(entry: AuditTrailEntry, occurredAt: Date): Promise<string> {
    const basePath = deriveAuditLogFilePath(this.baseDirectory, occurredAt, entry.requestId);
    await this.ensureDirectory(path.dirname(basePath));

    if (await this.shouldRotate(basePath)) {
      const rotatedPath = this.composeRotatedPath(basePath, occurredAt);
      await this.ensureDirectory(path.dirname(rotatedPath));
      return rotatedPath;
    }

    return basePath;
  }

  private async ensureDirectory(directory: string): Promise<void> {
    await fs.mkdir(directory, { recursive: true });
  }

  private async shouldRotate(filePath: string): Promise<boolean> {
    try {
      const stats = await fs.stat(filePath);
      return stats.size >= this.maxFileSizeBytes;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    }
  }

  private composeRotatedPath(originalPath: string, occurredAt: Date): string {
    const directory = path.dirname(originalPath);
    const extension = path.extname(originalPath);
    const baseName = path.basename(originalPath, extension);
    const timestamp = occurredAt.toISOString().replace(/[:.]/g, "-");
    return path.join(directory, `${baseName}-${timestamp}${extension}`);
  }
}

export function summarizeWhitelistDiff(
  previousSnapshot: WhitelistSnapshot | undefined,
  nextSnapshot: WhitelistSnapshot
): string {
  if (!previousSnapshot) {
    return `Reloaded whitelist with ${nextSnapshot.entries.length} entries (checksum=${nextSnapshot.checksum})`;
  }

  const previousEntries = new Map(previousSnapshot.entries.map((entry) => [entry.id, entry]));
  const nextEntries = new Map(nextSnapshot.entries.map((entry) => [entry.id, entry]));

  const added = [...nextEntries.keys()].filter((id) => !previousEntries.has(id));
  const removed = [...previousEntries.keys()].filter((id) => !nextEntries.has(id));
  const updated = [...nextEntries.entries()]
    .filter(([id, entry]) => {
      const before = previousEntries.get(id);
      if (!before) {
        return false;
      }
      return JSON.stringify(before) !== JSON.stringify(entry);
    })
    .map(([id]) => id);

  const changes: string[] = [];
  if (added.length > 0) {
    changes.push(`added: ${added.join(", ")}`);
  }
  if (removed.length > 0) {
    changes.push(`removed: ${removed.join(", ")}`);
  }
  if (updated.length > 0) {
    changes.push(`updated: ${updated.join(", ")}`);
  }

  if (changes.length === 0) {
    return `Reloaded whitelist with no entry changes (checksum=${nextSnapshot.checksum})`;
  }

  return `Reloaded whitelist (${changes.join("; ")}) -> checksum=${nextSnapshot.checksum}`;
}
