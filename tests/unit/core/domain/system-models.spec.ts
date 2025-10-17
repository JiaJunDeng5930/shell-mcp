import { describe, expect, it } from "vitest";

import {
  AuditTrailEntry,
  ServiceHealthSnapshot,
  validateAuditTrailEntry,
  validateServiceHealthSnapshot
} from "@src/core/domain/system-models";

describe("AuditTrailEntry validation", () => {
  const validEntry: AuditTrailEntry = {
    id: "20251017T103000Z-a51ad3ba-51df-4f72-935f-97cd4e6506da",
    requestId: "5a924c3b-0adc-420f-8ea4-17972b32b83e",
    commandSignature: "df -h --target /",
    requestedBy: "duty-engineer",
    outcome: "SUCCEEDED",
    durationMs: 1200,
    logFilePath: "/var/log/mcp/audit/20251017.log",
    notes: "定期巡检"
  };

  it("accepts a complete audit entry", () => {
    expect(validateAuditTrailEntry(validEntry)).toHaveLength(0);
  });

  it("rejects entry when outcome is not supported", () => {
    const issues = validateAuditTrailEntry({
      ...validEntry,
      outcome: "UNKNOWN" as AuditTrailEntry["outcome"]
    });

    expect(issues).toContainEqual(
      expect.objectContaining({
        field: "outcome"
      })
    );
  });

  it("rejects entry when log file path points outside read only directory", () => {
    const issues = validateAuditTrailEntry({
      ...validEntry,
      logFilePath: "../../etc/passwd"
    });

    expect(issues).toContainEqual(
      expect.objectContaining({
        field: "logFilePath"
      })
    );
  });
});

describe("ServiceHealthSnapshot validation", () => {
  const validSnapshot: ServiceHealthSnapshot = {
    status: "READY",
    uptimeSeconds: 3600,
    activeRequests: 0,
    lastWhitelistReloadedAt: new Date("2025-10-17T09:55:00Z").toISOString(),
    errors: []
  };

  it("accepts a healthy snapshot", () => {
    expect(validateServiceHealthSnapshot(validSnapshot)).toHaveLength(0);
  });

  it("rejects when status is invalid", () => {
    const issues = validateServiceHealthSnapshot({
      ...validSnapshot,
      status: "BROKEN" as ServiceHealthSnapshot["status"]
    });

    expect(issues).toContainEqual(
      expect.objectContaining({
        field: "status"
      })
    );
  });

  it("rejects when errors list exceeds limit", () => {
    const issues = validateServiceHealthSnapshot({
      ...validSnapshot,
      errors: new Array(11).fill("too many")
    });

    expect(issues).toContainEqual(
      expect.objectContaining({
        field: "errors"
      })
    );
  });
});
