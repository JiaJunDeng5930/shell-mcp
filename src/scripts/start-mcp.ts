import net from "node:net";

export async function ensureAvailablePort(preferredPort: number, maxAttempts = 20): Promise<number> {
  if (!Number.isInteger(preferredPort) || preferredPort <= 0) {
    throw new Error("Preferred port must be a positive integer");
  }

  let candidate = preferredPort;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const available = await isPortFree(candidate);
    if (available) {
      return candidate;
    }
    candidate += 1;
  }

  throw new Error(`Unable to find available port within ${maxAttempts} attempts`);
}

async function isPortFree(port: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const server = net.createServer();
    server.once("error", () => {
      server.close(() => resolve(false));
    });
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}
