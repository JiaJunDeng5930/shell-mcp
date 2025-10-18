import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

const scriptPath = path.resolve("scripts/start-mcp.sh");

describe("start-mcp shell script", () => {
  let workingDirectory: string;
  let whitelistFilePath: string;
  let logDirectory: string;

  beforeEach(async () => {
    workingDirectory = await fs.mkdtemp(path.join(tmpdir(), "start-mcp-"));
    whitelistFilePath = path.join(workingDirectory, "whitelist.json5");
    logDirectory = path.join(workingDirectory, "logs");
    await fs.mkdir(logDirectory, { recursive: true });
    await fs.writeFile(
      whitelistFilePath,
      `[
        {
          id: "list-processes",
          executable: "echo",
          argumentsTemplate: ["hello"],
          enabled: true
        }
      ]`,
      "utf8"
    );
  });

  afterEach(async () => {
    if (workingDirectory) {
      await fs.rm(workingDirectory, { recursive: true, force: true });
    }
  });

  it("exits with success when server launches", async () => {
    const child = spawn(scriptPath, [
      "--port",
      "4400",
      "--whitelist",
      whitelistFilePath,
      "--logs",
      logDirectory
    ]);

    await expect(waitForOutput(child, /MCP server is running/)).resolves.toBeTruthy();
    child.kill("SIGINT");
    await once(child, "exit");
  });

  it("suggests alternate port when preferred is busy", async () => {
    const blocker = await reservePort(4500);

    const child = spawn(scriptPath, [
      "--port",
      String(blocker.port),
      "--whitelist",
      whitelistFilePath,
      "--logs",
      logDirectory
    ]);

    await expect(waitForOutput(child, /alternate port/i)).resolves.toBeTruthy();
    child.kill("SIGINT");
    blocker.server.close();
    await once(child, "exit");
  });
});

async function reservePort(port: number): Promise<{ port: number; server: import("node:net").Server }> {
  const net = await import("node:net");
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  return { port, server };
}

async function waitForOutput(child: ReturnType<typeof spawn>, pattern: RegExp): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const onData = (data: Buffer) => {
      const text = data.toString();
      if (pattern.test(text)) {
        cleanup();
        resolve(true);
      }
    };

    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    const onExit = (code: number | null) => {
      cleanup();
      reject(new Error(`Process exited with code ${code}`));
    };

    const cleanup = () => {
      child.stdout?.off("data", onData);
      child.off("error", onError);
      child.off("exit", onExit);
    };

    child.stdout?.on("data", onData);
    child.on("error", onError);
    child.on("exit", onExit);
  });
}
