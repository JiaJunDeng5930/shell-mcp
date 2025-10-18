import type { Application, Request, Response, NextFunction } from "express";

import type { CommandExecutor } from "@src/core/execution/CommandExecutor";
import type { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import type { ExecutionStreamCoordinator } from "@src/core/execution/ExecutionStreamCoordinator";
import type { WhitelistGuard } from "@src/core/execution/WhitelistGuard";

export type ExecuteCommandRouteDependencies = {
  whitelistGuard: WhitelistGuard;
  commandExecutor: CommandExecutor;
  statusTracker: ExecutionStatusTracker;
  streamCoordinator: ExecutionStreamCoordinator;
  defaultTimeoutSeconds?: number;
};

const DEFAULT_TIMEOUT_SECONDS = 30;

export function registerExecuteCommandRoute(
  app: Application,
  dependencies: ExecuteCommandRouteDependencies
): void {
  app.post(
    "/mcp/commands/execute",
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const { commandId, arguments: args, requestedBy, timeoutSeconds } = request.body ?? {};

        if (typeof commandId !== "string" || !Array.isArray(args)) {
          response.status(422).json({
            code: "VALIDATION_ERROR",
            message: "commandId and arguments must be provided"
          });
          return;
        }

        const normalizedArguments = args.map((argument) => String(argument));
        const normalizedRequestedBy = typeof requestedBy === "string" ? requestedBy : "anonymous";
        const normalizedTimeout = typeof timeoutSeconds === "number" ? timeoutSeconds : undefined;

        const authorized = await dependencies.whitelistGuard.authorizeExecution({
          commandId,
          arguments: normalizedArguments,
          requestedBy: normalizedRequestedBy,
          timeoutSeconds: normalizedTimeout ?? dependencies.defaultTimeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS
        });

        const requestId = authorized.request.requestId;

        dependencies.commandExecutor
          .execute(authorized, {
            onEvent: (event) => dependencies.streamCoordinator.publish(event)
          })
          .catch((error) => {
            // Allow status tracker and audit facilities to record failure; surface via console for now.
            if (process.env.NODE_ENV !== "test") {
              console.error("Command execution failed", error);
            }
          });

        response.status(200).json({
          requestId,
          streamEndpoint: `/mcp/commands/${requestId}/stream`
        });
      } catch (error) {
        next(error);
      }
    }
  );
}
