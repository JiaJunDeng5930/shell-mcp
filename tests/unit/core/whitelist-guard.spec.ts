import { describe, expect, it } from "vitest";

import type { CommandWhitelistEntry } from "@src/core/domain/command-models";
import { isMcpError } from "@src/core/errors/mcp-error";
import { WhitelistGuard } from "@src/core/execution/WhitelistGuard";

class InMemoryWhitelistRepository {
  constructor(private readonly entries: CommandWhitelistEntry[] = []) {}

  public getEntry(commandId: string): CommandWhitelistEntry | undefined {
    return this.entries.find((entry) => entry.id === commandId);
  }
}

describe("WhitelistGuard", () => {
  it("rejects commands that are not present in the whitelist", async () => {
    const repository = new InMemoryWhitelistRepository([]);
    const guard = new WhitelistGuard({
      whitelistRepository: repository as unknown as { getEntry: (id: string) => CommandWhitelistEntry | undefined }
    });

    await expect(
      guard.authorizeExecution({
        commandId: "unknown-command",
        arguments: [],
        requestedBy: "unit-test",
        timeoutSeconds: 30
      })
    ).rejects.toSatisfy((error: unknown) => isMcpError(error) && error.code === "COMMAND_REJECTED");
  });
});
