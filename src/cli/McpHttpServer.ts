import type { Server } from "node:http";

import express, { type Application, type NextFunction, type Request, type Response } from "express";

import { ExecutionStreamCoordinator } from "@src/core/execution/ExecutionStreamCoordinator";
import type { CommandExecutor } from "@src/core/execution/CommandExecutor";
import type { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import type { WhitelistGuard } from "@src/core/execution/WhitelistGuard";
import type { WhitelistRepository, WhitelistSnapshot } from "@src/config/WhitelistRepository";
import type { WhitelistWatcher } from "@src/config/WhitelistWatcher";
import type { AuditTrailWriter } from "@src/logging/AuditTrailWriter";
import { isMcpError } from "@src/core/errors/mcp-error";
import { registerCommandStatusRoute } from "@src/cli/routes/command-status-route";
import { registerCommandStreamRoute } from "@src/cli/routes/command-stream-route";
import { registerExecuteCommandRoute } from "@src/cli/routes/execute-command-route";
import { registerWhitelistReloadRoute } from "@src/cli/routes/whitelist-reload-route";
import { registerHealthRoute } from "@src/cli/routes/health-route";

export type McpHttpServerDependencies = {
  whitelistGuard: WhitelistGuard;
  commandExecutor: CommandExecutorLike;
  statusTracker: ExecutionStatusTracker;
  whitelistRepository: Pick<WhitelistRepository, "reload" | "getChecksum">;
  whitelistWatcher?: Pick<WhitelistWatcher, "reload" | "getSnapshot">;
  createAuditTrailWriter?: () => AuditTrailWriter;
  getWhitelistSnapshot?: () => WhitelistSnapshot | undefined;
  getHealthErrors?: () => string[];
  getLastSuccessfulWhitelistReload?: () => Date | undefined;
};

type CommandExecutorLike = Pick<CommandExecutor, "execute">;

export class McpHttpServer {
  private readonly expressApp: Application;

  private readonly streamCoordinator = new ExecutionStreamCoordinator();

  private readonly startedAt = new Date();

  constructor(private readonly dependencies: McpHttpServerDependencies) {
    this.expressApp = express();
    this.expressApp.use(express.json({ strict: false }));

    registerExecuteCommandRoute(this.expressApp, {
      whitelistGuard: dependencies.whitelistGuard,
      commandExecutor: dependencies.commandExecutor,
      statusTracker: dependencies.statusTracker,
      streamCoordinator: this.streamCoordinator
    });

    registerCommandStatusRoute(this.expressApp, {
      statusTracker: dependencies.statusTracker
    });

    registerCommandStreamRoute(this.expressApp, {
      streamCoordinator: this.streamCoordinator
    });

    registerWhitelistReloadRoute(this.expressApp, {
      whitelistRepository: this.dependencies.whitelistRepository,
      whitelistWatcher: this.dependencies.whitelistWatcher,
      createAuditTrailWriter: this.dependencies.createAuditTrailWriter
    });

    registerHealthRoute(this.expressApp, {
      startedAt: this.startedAt,
      statusTracker: this.dependencies.statusTracker,
      getWhitelistSnapshot:
        this.dependencies.getWhitelistSnapshot ??
        (() => this.dependencies.whitelistWatcher?.getSnapshot?.()),
      getHealthErrors: this.dependencies.getHealthErrors,
      getLastSuccessfulReload: this.dependencies.getLastSuccessfulWhitelistReload
    });

    this.expressApp.use(this.errorHandler.bind(this));
  }

  public app(): Application {
    return this.expressApp;
  }

  public listen(port: number, host = "127.0.0.1"): Server {
    return this.expressApp.listen(port, host);
  }

  private errorHandler(error: unknown, _request: Request, response: Response, _next: NextFunction): void {
    if (isMcpError(error)) {
      const statusCode = mapMcpErrorCode(error.code);
      response.status(statusCode).json({
        code: error.code,
        message: error.message,
        details: error.details
      });
      return;
    }

    console.error("Unhandled error in MCP HTTP server", error);
    response.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Unexpected error",
      details: null
    });
  }
}

function mapMcpErrorCode(code: string): number {
  switch (code) {
    case "WHITELIST_ENTRY_MISSING":
      return 404;
    case "WHITELIST_ENTRY_DISABLED":
    case "COMMAND_REJECTED":
      return 403;
    case "INVALID_REQUEST_SCHEMA":
      return 422;
    case "COMMAND_TIMEOUT":
      return 504;
    case "COMMAND_EXECUTION_FAILED":
    case "WHITELIST_LOAD_FAILED":
    case "AUDIT_LOG_WRITE_FAILED":
    case "INTERNAL_FAILURE":
      return 500;
    default:
      return 500;
  }
}
