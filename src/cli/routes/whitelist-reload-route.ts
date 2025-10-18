import { randomUUID } from "node:crypto";

import type { Application, NextFunction, Request, Response } from "express";

import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";
import type { WhitelistWatcher } from "@src/config/WhitelistWatcher";
import type { AuditTrailEntry } from "@src/core/domain/system-models";
import type { McpError } from "@src/core/errors/mcp-error";
import { isMcpError } from "@src/core/errors/mcp-error";
import type { AuditTrailWriter } from "@src/logging/AuditTrailWriter";
import { summarizeWhitelistDiff } from "@src/logging/FileAuditTrailWriter";

export type WhitelistReloadRouteDependencies = {
  whitelistWatcher?: Pick<WhitelistWatcher, "reload" | "getSnapshot">;
  whitelistRepository: {
    reload: () => Promise<WhitelistSnapshot>;
    getChecksum: () => string | undefined;
  };
  createAuditTrailWriter?: () => AuditTrailWriter;
};

export function registerWhitelistReloadRoute(
  app: Application,
  dependencies: WhitelistReloadRouteDependencies
): void {
  app.post(
    "/mcp/whitelist/reload",
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const previousSnapshot = dependencies.whitelistWatcher?.getSnapshot?.();
        const snapshot = await triggerReload(dependencies);

        await recordReloadEvent(
          dependencies,
          previousSnapshot,
          snapshot,
          request.body?.requestedBy
        );

        response.status(200).json({
          reloadedAt: snapshot.loadedAt.toISOString(),
          activeEntries: snapshot.entries.length,
          checksum: snapshot.checksum,
          warnings: []
        });
      } catch (error) {
        handleReloadFailure(error, dependencies, response, next);
      }
    }
  );
}

async function triggerReload(
  dependencies: WhitelistReloadRouteDependencies
): Promise<WhitelistSnapshot> {
  if (dependencies.whitelistWatcher) {
    return dependencies.whitelistWatcher.reload();
  }
  return dependencies.whitelistRepository.reload();
}

function handleReloadFailure(
  error: unknown,
  dependencies: WhitelistReloadRouteDependencies,
  response: Response,
  next: NextFunction
): void {
  if (!isMcpError(error)) {
    next(error);
    return;
  }

  const checksum = dependencies.whitelistRepository.getChecksum?.();
  response.status(500).json({
    code: error.code,
    message: error.message,
    checksum: checksum ?? null,
    details: error.details
  });
}

async function recordReloadEvent(
  dependencies: WhitelistReloadRouteDependencies,
  previousSnapshot: WhitelistSnapshot | undefined,
  nextSnapshot: WhitelistSnapshot,
  requestedBy: unknown
): Promise<void> {
  if (!dependencies.createAuditTrailWriter) {
    return;
  }

  const writer = dependencies.createAuditTrailWriter();
  const entry: AuditTrailEntry = {
    id: composeAuditIdentifier(nextSnapshot.loadedAt, nextSnapshot.checksum),
    requestId: randomUUID(),
    commandSignature: "whitelist.reload",
    requestedBy: typeof requestedBy === "string" && requestedBy.length > 0 ? requestedBy : "system",
    outcome: "SUCCEEDED",
    durationMs: 0,
    notes: summarizeWhitelistDiff(previousSnapshot, nextSnapshot)
  };

  await writer.append(entry);
  await writer.flush();
}

function composeAuditIdentifier(timestamp: Date, checksum: string): string {
  return `${timestamp.toISOString().replace(/[-:]/g, "").replace(/\..+$/, "")}-reload-${checksum.slice(0, 8)}`;
}
