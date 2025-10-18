import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { WhitelistRepository } from "@src/config/WhitelistRepository";
import { WhitelistWatcher } from "@src/config/WhitelistWatcher";

const sampleFile = `[
  {
    id: "check-disk",
    executable: "df",
    argumentsTemplate: ["-h"],
    enabled: true
  }
]`;

const updatedFile = `[
  {
    id: "check-memory",
    executable: "free",
    argumentsTemplate: ["-h"],
    enabled: true
  }
]`;

describe("Whitelist hot reload", () => {
  let workingDirectory: string;
  let whitelistFilePath: string;

  beforeEach(async () => {
    workingDirectory = await fs.mkdtemp(path.join(tmpdir(), "whitelist-reload-"));
    whitelistFilePath = path.join(workingDirectory, "whitelist.json5");
    await fs.writeFile(whitelistFilePath, sampleFile, "utf8");
  });

  afterEach(async () => {
    await fs.rm(workingDirectory, { recursive: true, force: true });
  });

  it("reloads repository when file changes", async () => {
    const repository = new WhitelistRepository(whitelistFilePath);
    const initialSnapshot = await repository.load();

    const watcher = new WhitelistWatcher({ repository, filePath: whitelistFilePath });

    await fs.writeFile(whitelistFilePath, updatedFile, "utf8");

    const refreshedSnapshot = await watcher.reload();

    expect(refreshedSnapshot.checksum).not.toBe(initialSnapshot.checksum);
    expect(refreshedSnapshot.entries.some((entry) => entry.id === "check-memory")).toBe(true);
  });
});
