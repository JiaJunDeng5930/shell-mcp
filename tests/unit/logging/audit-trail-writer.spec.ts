import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  deriveAuditLogFilePath,
  formatAuditTrailEntry
} from "@src/logging/AuditTrailWriter";

describe("Audit trail formatting", () => {
  it("produces newline delimited JSON with canonical fields", () => {
    const serialized = formatAuditTrailEntry({
      id: "20251017T103000Z-a51ad3ba-51df-4f72-935f-97cd4e6506da",
      requestId: "5a924c3b-0adc-420f-8ea4-17972b32b83e",
      commandSignature: "df -h --target /",
      requestedBy: "duty-engineer",
      outcome: "SUCCEEDED",
      durationMs: 1200,
      logFilePath: "",
      notes: "定期巡检"
    });

    expect(serialized.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(serialized);
    expect(parsed).toMatchObject({
      id: "20251017T103000Z-a51ad3ba-51df-4f72-935f-97cd4e6506da",
      commandSignature: "df -h --target /",
      outcome: "SUCCEEDED"
    });
  });
});

describe("Audit log file path derivation", () => {
  it("uses request date to nest logs by day", () => {
    const result = deriveAuditLogFilePath(
      "/var/log/mcp",
      new Date("2025-10-17T11:23:00Z"),
      "5a924c3b-0adc-420f-8ea4-17972b32b83e"
    );

    expect(result).toBe(path.join("/var/log/mcp", "2025-10-17", "5a924c3b-0adc-420f-8ea4-17972b32b83e.log"));
  });

  it("sanitizes request identifiers to avoid traversal", () => {
    const result = deriveAuditLogFilePath(
      "/var/log/mcp",
      new Date("2025-10-17T11:23:00Z"),
      "../../etc/passwd"
    );

    expect(result).toBe(path.join("/var/log/mcp", "2025-10-17", "etc_passwd.log"));
  });
});
