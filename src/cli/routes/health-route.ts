import type { Application, Request, Response } from "express";

import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";
import type { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import type { ServiceHealthSnapshot } from "@src/core/domain/system-models";

export type HealthRouteDependencies = {
  startedAt: Date;
  statusTracker: ExecutionStatusTracker;
  getWhitelistSnapshot?: () => WhitelistSnapshot | undefined;
  getHealthErrors?: () => string[];
  getLastSuccessfulReload?: () => Date | undefined;
};

export function registerHealthRoute(
  app: Application,
  dependencies: HealthRouteDependencies
): void {
  app.get("/mcp/health", (_request: Request, response: Response) => {
    const snapshot = buildHealthSnapshot(dependencies);
    response.status(200).json(snapshot);
  });
}

function buildHealthSnapshot(dependencies: HealthRouteDependencies): ServiceHealthSnapshot {
  const uptimeSeconds = Math.max(0, Math.floor((Date.now() - dependencies.startedAt.getTime()) / 1000));
  const whitelistSnapshot = dependencies.getWhitelistSnapshot?.();
  const errors = dependencies.getHealthErrors?.() ?? [];
  const lastSuccessfulReload =
    whitelistSnapshot?.loadedAt ?? dependencies.getLastSuccessfulReload?.() ?? dependencies.startedAt;

  let status: ServiceHealthSnapshot["status"] = "READY";
  if (!whitelistSnapshot) {
    status = errors.length > 0 ? "FAILED" : "DEGRADED";
  }
  if (errors.length > 0 && whitelistSnapshot) {
    status = "DEGRADED";
  }

  return {
    status,
    uptimeSeconds,
    activeRequests: dependencies.statusTracker.getActiveRequestCount(),
    lastWhitelistReloadedAt: lastSuccessfulReload.toISOString(),
    errors: errors.slice(0, 10)
  };
}
