import crypto from "node:crypto";
import { promises as fs } from "node:fs";

import { parse as parseJson5 } from "json5";

import {
  CommandWhitelistEntry,
  ValidationIssue,
  validateCommandWhitelistEntry
} from "@src/core/domain/command-models";
import { createMcpError } from "@src/core/errors/mcp-error";

export type WhitelistSnapshot = {
  entries: CommandWhitelistEntry[];
  entriesById: Map<string, CommandWhitelistEntry>;
  checksum: string;
  loadedAt: Date;
};

export class WhitelistRepository {
  private snapshot: WhitelistSnapshot | undefined;

  constructor(private readonly whitelistFilePath: string) {}

  public async load(): Promise<WhitelistSnapshot> {
    if (this.snapshot) {
      return this.snapshot;
    }
    this.snapshot = await this.loadFromDisk();
    return this.snapshot;
  }

  public async reload(): Promise<WhitelistSnapshot> {
    this.snapshot = await this.loadFromDisk();
    return this.snapshot;
  }

  public getEntry(commandId: string): CommandWhitelistEntry | undefined {
    return this.snapshot?.entriesById.get(commandId);
  }

  public getChecksum(): string | undefined {
    return this.snapshot?.checksum;
  }

  private async loadFromDisk(): Promise<WhitelistSnapshot> {
    const fileContent = await this.readWhitelistFile();
    const parsedCandidates = this.parseWhitelist(fileContent);

    const normalizedEntries = this.validateEntries(parsedCandidates);
    const checksum = crypto.createHash("sha256").update(fileContent).digest("hex");
    const entriesById = new Map(normalizedEntries.map((entry) => [entry.id, entry]));

    return {
      entries: normalizedEntries,
      entriesById,
      checksum,
      loadedAt: new Date()
    };
  }

  private async readWhitelistFile(): Promise<string> {
    try {
      return await fs.readFile(this.whitelistFilePath, "utf8");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown error";
      throw createMcpError("WHITELIST_LOAD_FAILED", {
        reason: `Unable to read whitelist file: ${reason}`
      });
    }
  }

  private parseWhitelist(fileContent: string): unknown {
    try {
      return parseJson5(fileContent);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown JSON5 parse error";
      throw createMcpError("WHITELIST_LOAD_FAILED", {
        reason: `Invalid JSON5 format: ${reason}`
      });
    }
  }

  private validateEntries(rawEntries: unknown): CommandWhitelistEntry[] {
    if (!Array.isArray(rawEntries)) {
      throw createMcpError("WHITELIST_LOAD_FAILED", {
        reason: "Whitelist file must contain an array of command entries"
      });
    }

    const normalizedEntries: CommandWhitelistEntry[] = [];
    const encounteredIds = new Set<string>();
    const aggregatedIssues: ValidationIssue[] = [];

    for (const [index, candidate] of rawEntries.entries()) {
      if (!candidate || typeof candidate !== "object") {
        aggregatedIssues.push({
          field: `entry[${index}]`,
          message: "Whitelist entry must be an object"
        });
        continue;
      }

      const normalizedCandidate = this.normalizeCandidate(candidate as Record<string, unknown>);
      const issues = validateCommandWhitelistEntry(normalizedCandidate);

      if (issues.length > 0) {
        issues.forEach((issue) => {
          aggregatedIssues.push({
            field: `entry[${index}].${issue.field}`,
            message: issue.message
          });
        });
        continue;
      }

      if (encounteredIds.has(normalizedCandidate.id)) {
        aggregatedIssues.push({
          field: `entry[${index}].id`,
          message: `Duplicate command id '${normalizedCandidate.id}'`
        });
        continue;
      }

      encounteredIds.add(normalizedCandidate.id);
      normalizedEntries.push(normalizedCandidate);
    }

    if (aggregatedIssues.length > 0) {
      const reason = aggregatedIssues.map((issue) => `${issue.field}: ${issue.message}`).join("; ");
      throw createMcpError("WHITELIST_LOAD_FAILED", { reason, metadata: { issues: aggregatedIssues } });
    }

    return normalizedEntries;
  }

  private normalizeCandidate(candidate: Record<string, unknown>): CommandWhitelistEntry {
    const parameterConstraints = candidate.parameterConstraints as CommandWhitelistEntry["parameterConstraints"];

    return {
      id: String(candidate.id ?? ""),
      executable: String(candidate.executable ?? ""),
      argumentsTemplate: Array.isArray(candidate.argumentsTemplate)
        ? candidate.argumentsTemplate.map((argument) => String(argument))
        : [],
      parameterConstraints,
      workingDirectory:
        typeof candidate.workingDirectory === "string" ? candidate.workingDirectory : undefined,
      enabled:
        typeof candidate.enabled === "boolean"
          ? candidate.enabled
          : candidate.enabled === undefined || candidate.enabled === null
            ? true
            : Boolean(candidate.enabled)
    };
  }
}
