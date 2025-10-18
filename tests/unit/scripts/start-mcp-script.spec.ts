import net from "node:net";

import { afterAll, describe, expect, it } from "vitest";

import { ensureAvailablePort } from "@src/scripts/start-mcp";

describe("start-mcp script helpers", () => {
  const occupiedServers: net.Server[] = [];

  afterAll(async () => {
    await Promise.all(
      occupiedServers.map((server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        })
      )
    );
  });

  it("returns preferred port when available", async () => {
    const port = await ensureAvailablePort(4567);
    expect(port).toBe(4567);
  });

  it("selects next free port when preferred is busy", async () => {
    const occupiedPort = await reservePort();
    const selectedPort = await ensureAvailablePort(occupiedPort);
    expect(selectedPort).not.toBe(occupiedPort);
  });

  async function reservePort(): Promise<number> {
    const server = net.createServer();
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, () => resolve());
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Unable to determine bound port");
    }
    occupiedServers.push(server);
    return address.port;
  }
});
