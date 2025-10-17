import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isMcpError } from "@src/core/errors/mcp-error";
import { WhitelistRepository } from "@src/config/WhitelistRepository";

const repositoryFileName = "whitelist.json5";

describe("WhitelistRepository", () => {
  let workingDirectory: string;
  let repositoryFilePath: string;

  beforeEach(async () => {
    workingDirectory = await fs.mkdtemp(path.join(tmpdir(), "whitelist-tests-"));
    repositoryFilePath = path.join(workingDirectory, repositoryFileName);
  });

  afterEach(async () => {
    await fs.rm(workingDirectory, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("loads whitelist entries and calculates checksum", async () => {
    const whitelistContent = `// sample whitelist\n[
      {
        id: "check-disk-usage",
        executable: "df",
        argumentsTemplate: ["-h", "--target", "{{mount}}"],
        parameterConstraints: {
          mount: { allowedValues: ["/", "/data"] }
        },
        enabled: true
      }
    ]`;
    await fs.writeFile(repositoryFilePath, whitelistContent, "utf8");

    const repository = new WhitelistRepository(repositoryFilePath);
    const snapshot = await repository.load();

    expect(snapshot.entries).toHaveLength(1);
    expect(snapshot.entries[0]?.id).toBe("check-disk-usage");

    const expectedChecksum = crypto.createHash("sha256").update(whitelistContent).digest("hex");
    expect(snapshot.checksum).toBe(expectedChecksum);
  });

  it("returns cached snapshot on subsequent calls", async () => {
    const whitelistContent = `[
      {
        id: "collect-logs",
        executable: "tar",
        argumentsTemplate: ["-czf", "{{archive}}", "/var/log"],
        parameterConstraints: {
          archive: { pattern: "^[-a-zA-Z0-9_.]+\\\.tar\\.gz$" }
        },
        enabled: true
      }
    ]`;
    await fs.writeFile(repositoryFilePath, whitelistContent, "utf8");

    const repository = new WhitelistRepository(repositoryFilePath);
    const readSpy = vi.spyOn(fs, "readFile");

    await repository.load();
    await repository.load();

    expect(readSpy).toHaveBeenCalledTimes(1);
  });

  it("reloads content when requested", async () => {
    await fs.writeFile(
      repositoryFilePath,
      `[
        {
          id: "collect-logs",
          executable: "tar",
          argumentsTemplate: ["-czf", "{{archive}}", "/var/log"],
          parameterConstraints: {
            archive: { pattern: "^[-a-zA-Z0-9_.]+\\\.tar\\.gz$" }
          },
          enabled: true
        }
      ]`,
      "utf8"
    );

    const repository = new WhitelistRepository(repositoryFilePath);
    const snapshot = await repository.load();

    await fs.writeFile(
      repositoryFilePath,
      `[
        {
          id: "check-disk-usage",
          executable: "df",
          argumentsTemplate: ["-h"],
          enabled: true
        }
      ]`,
      "utf8"
    );

    const refreshedSnapshot = await repository.reload();

    expect(refreshedSnapshot.checksum).not.toBe(snapshot.checksum);
    expect(refreshedSnapshot.entries[0]?.id).toBe("check-disk-usage");
  });

  it("throws MCP error when configuration is invalid", async () => {
    await fs.writeFile(
      repositoryFilePath,
      `[{ id: "invalid entry", executable: "df", argumentsTemplate: [] }]`,
      "utf8"
    );

    const repository = new WhitelistRepository(repositoryFilePath);

    await expect(repository.load()).rejects.toSatisfy((error: unknown) => {
      return isMcpError(error) && error.code === "WHITELIST_LOAD_FAILED";
    });
  });
});
