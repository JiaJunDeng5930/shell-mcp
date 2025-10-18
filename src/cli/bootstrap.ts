import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { ensureAvailablePort } from "@src/scripts/start-mcp";
import { ApplicationContext } from "@src/core/runtime/ApplicationContext";
import { ExecutionStatusTracker } from "@src/core/execution/ExecutionStatusTracker";
import { CommandExecutor } from "@src/core/execution/CommandExecutor";
import { WhitelistGuard } from "@src/core/execution/WhitelistGuard";
import { McpHttpServer } from "@src/cli/McpHttpServer";
import { FileAuditTrailWriter } from "@src/logging/FileAuditTrailWriter";
import { WhitelistWatcher } from "@src/config/WhitelistWatcher";
import type { WhitelistSnapshot } from "@src/config/WhitelistRepository";

type HealthState = {
  snapshot: WhitelistSnapshot | undefined;
  errors: string[];
};

const DEFAULT_PORT = 3333;
const DEFAULT_WHITELIST_PATH = path.resolve(process.cwd(), "config/whitelist.json5");
const DEFAULT_AUDIT_LOG_DIR = path.resolve(process.cwd(), "logs/mcp");

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const whitelistFilePath = options.whitelistFilePath ?? DEFAULT_WHITELIST_PATH;
  const auditLogDirectory = options.auditLogDirectory ?? DEFAULT_AUDIT_LOG_DIR;

  await fs.mkdir(path.dirname(whitelistFilePath), { recursive: true });
  await fs.mkdir(auditLogDirectory, { recursive: true });

  const desiredPort = options.port ?? DEFAULT_PORT;
  const statusTracker = new ExecutionStatusTracker();
  const healthState: HealthState = { snapshot: undefined, errors: [] };
  let lastSuccessfulReload: Date | undefined;

  const context = new ApplicationContext<CommandExecutor>({
    whitelistFilePath,
    auditLogDirectory,
    createAuditTrailWriter: ({ auditLogDirectory: directory }) =>
      new FileAuditTrailWriter({ baseDirectory: directory }),
    createCommandExecutor: ({ createAuditTrailWriter }) =>
      new CommandExecutor({
        statusTracker,
        createAuditTrailWriter
      }),
    createWhitelistWatcher: ({ repository, filePath, onReload }) =>
      new WhitelistWatcher({
        repository,
        filePath,
        onReload: (snapshot) => {
          healthState.snapshot = snapshot;
          healthState.errors = [];
          lastSuccessfulReload = snapshot.loadedAt;
          onReload(snapshot);
        },
        onReloadFailure: (error) => {
          healthState.errors = [formatErrorMessage(error)];
        }
      })
  });

  const whitelistRepository = context.getWhitelistRepository();
  const initialSnapshot = await whitelistRepository.load();
  healthState.snapshot = initialSnapshot;
  lastSuccessfulReload = initialSnapshot.loadedAt;

  const whitelistGuard = new WhitelistGuard({
    whitelistRepository,
    requestIdGenerator: randomUUID
  });

  const whitelistWatcher = context.getWhitelistWatcher();
  await whitelistWatcher.start?.();

  const commandExecutor = context.getCommandExecutor();

  const actualPort = await ensureAvailablePort(desiredPort);
  const server = new McpHttpServer({
    whitelistGuard,
    commandExecutor,
    statusTracker,
    whitelistRepository,
    whitelistWatcher,
    createAuditTrailWriter: () => context.createAuditTrailWriter(),
    getWhitelistSnapshot: () => healthState.snapshot,
    getHealthErrors: () => [...healthState.errors],
    getLastSuccessfulWhitelistReload: () => lastSuccessfulReload
  });

  const httpServer = server.listen(actualPort);

  logStartupSummary({
    port: actualPort,
    whitelistFilePath,
    auditLogDirectory,
    requestedPort: desiredPort,
    whitelistChecksum: whitelistRepository.getChecksum() ?? "unknown"
  });

  const shutdown = async () => {
    console.log("Shutting down MCP server...");
    httpServer.close();
    await whitelistWatcher.stop?.();
    context.dispose();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

function parseCliArgs(argv: string[]): {
  port?: number;
  whitelistFilePath?: string;
  auditLogDirectory?: string;
} {
  const options: {
    port?: number;
    whitelistFilePath?: string;
    auditLogDirectory?: string;
  } = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if ((arg === "--port" || arg === "-p") && argv[index + 1]) {
      options.port = Number.parseInt(argv[index + 1] as string, 10);
      index += 1;
      continue;
    }
    if (arg === "--whitelist" && argv[index + 1]) {
      options.whitelistFilePath = path.resolve(process.cwd(), argv[index + 1] as string);
      index += 1;
      continue;
    }
    if (arg === "--logs" && argv[index + 1]) {
      options.auditLogDirectory = path.resolve(process.cwd(), argv[index + 1] as string);
      index += 1;
      continue;
    }
  }

  return options;
}

function logStartupSummary(details: {
  port: number;
  requestedPort: number;
  whitelistFilePath: string;
  auditLogDirectory: string;
  whitelistChecksum: string;
}): void {
  console.log("MCP server is running");
  if (details.port !== details.requestedPort) {
    console.log(
      `Preferred port ${details.requestedPort} unavailable; using alternate port ${details.port} instead.`
    );
  } else {
    console.log(`Port: ${details.port}`);
  }
  console.log(`Execute endpoint: http://127.0.0.1:${details.port}/mcp/commands/execute`);
  console.log(`Status endpoint: http://127.0.0.1:${details.port}/mcp/commands/{id}/status`);
  console.log(`Health endpoint: http://127.0.0.1:${details.port}/mcp/health`);
  console.log(`Whitelist: ${details.whitelistFilePath}`);
  console.log(`Whitelist checksum: ${details.whitelistChecksum}`);
  console.log(`Audit logs: ${details.auditLogDirectory}`);
}

main().catch((error) => {
  console.error("Failed to start MCP server:", error);
  process.exit(1);
});

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error ?? "Unknown error");
}
