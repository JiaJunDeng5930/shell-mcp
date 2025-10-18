import type { Application, Request, Response } from "express";

import type { ExecutionStreamCoordinator } from "@src/core/execution/ExecutionStreamCoordinator";

export type CommandStreamRouteDependencies = {
  streamCoordinator: ExecutionStreamCoordinator;
};

export function registerCommandStreamRoute(
  app: Application,
  dependencies: CommandStreamRouteDependencies
): void {
  app.get("/mcp/commands/:requestId/stream", (request: Request, response: Response) => {
    const { requestId } = request.params;
    dependencies.streamCoordinator.register(requestId, response);
  });
}
