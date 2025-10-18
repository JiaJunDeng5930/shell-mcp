import type { Application, Request, Response } from "express";

import type { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";

export type CommandStatusRouteDependencies = {
  statusTracker: ExecutionStatusTracker;
};

export function registerCommandStatusRoute(
  app: Application,
  dependencies: CommandStatusRouteDependencies
): void {
  app.get("/mcp/commands/:requestId/status", (request: Request, response: Response) => {
    const { requestId } = request.params;
    const snapshot = dependencies.statusTracker.get(requestId);

    if (!snapshot) {
      response.status(404).json({
        code: "NOT_FOUND",
        message: `Request '${requestId}' not found`
      });
      return;
    }

    response.status(200).json(snapshot);
  });
}
