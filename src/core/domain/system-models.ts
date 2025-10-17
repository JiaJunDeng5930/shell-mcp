import path from "node:path";

import type { CommandExecutionStatus, ValidationIssue } from "./command-models";

export type AuditTrailOutcome = CommandExecutionStatus;

export type AuditTrailEntry = {
  id: string;
  requestId: string;
  commandSignature: string;
  requestedBy: string;
  outcome: AuditTrailOutcome;
  durationMs: number;
  logFilePath?: string;
  notes?: string;
};

export type ServiceHealthStatus = "READY" | "DEGRADED" | "FAILED";

export type ServiceHealthSnapshot = {
  status: ServiceHealthStatus;
  uptimeSeconds: number;
  activeRequests: number;
  lastWhitelistReloadedAt?: string;
  errors: string[];
};

export type AuditTrailValidationOptions = {
  permittedAuditRoot?: string;
};

const defaultAuditTrailValidationOptions: Required<AuditTrailValidationOptions> = {
  permittedAuditRoot: "/var/log"
};

export function validateAuditTrailEntry(
  entry: AuditTrailEntry,
  options: AuditTrailValidationOptions = {}
): ValidationIssue[] {
  const appliedOptions = { ...defaultAuditTrailValidationOptions, ...options };
  const issues: ValidationIssue[] = [];

  if (!/^[0-9]{8}T[0-9]{6}Z-[0-9a-fA-F-]+$/.test(entry.id)) {
    issues.push({
      field: "id",
      message: "Audit entry id must follow timestamp-uuid convention"
    });
  }

  if (!isUuid(entry.requestId)) {
    issues.push({
      field: "requestId",
      message: "Request id must be a valid UUID"
    });
  }

  if (entry.commandSignature.trim().length === 0) {
    issues.push({
      field: "commandSignature",
      message: "Command signature must not be blank"
    });
  }

  if (entry.requestedBy.trim().length === 0) {
    issues.push({
      field: "requestedBy",
      message: "Requested by must not be blank"
    });
  }

  const validOutcomes: AuditTrailOutcome[] = [
    "SUCCEEDED",
    "FAILED",
    "REJECTED",
    "TIMEOUT",
    "INTERRUPTED"
  ];

  if (!validOutcomes.includes(entry.outcome)) {
    issues.push({
      field: "outcome",
      message: "Outcome must match a recognised command execution status"
    });
  }

  if (entry.durationMs < 0) {
    issues.push({
      field: "durationMs",
      message: "Duration must be a non-negative number"
    });
  }

  if (entry.logFilePath) {
    if (!path.isAbsolute(entry.logFilePath)) {
      issues.push({
        field: "logFilePath",
        message: "Log file path must be absolute"
      });
    } else {
      const normalizedLogPath = path.normalize(entry.logFilePath);
      const normalizedRoot = path.normalize(appliedOptions.permittedAuditRoot);
      if (!normalizedLogPath.startsWith(normalizedRoot)) {
        issues.push({
          field: "logFilePath",
          message: "Log file path must stay within the permitted audit directory"
        });
      }

      if (normalizedLogPath.includes(".." + path.sep)) {
        issues.push({
          field: "logFilePath",
          message: "Log file path must not traverse directories"
        });
      }
    }
  }

  if (entry.notes && entry.notes.length > 1024) {
    issues.push({
      field: "notes",
      message: "Notes must not exceed 1024 characters"
    });
  }

  return issues;
}

export type ServiceHealthValidationOptions = {
  errorListLimit?: number;
};

const defaultServiceHealthValidationOptions: Required<ServiceHealthValidationOptions> = {
  errorListLimit: 10
};

export function validateServiceHealthSnapshot(
  snapshot: ServiceHealthSnapshot,
  options: ServiceHealthValidationOptions = {}
): ValidationIssue[] {
  const appliedOptions = { ...defaultServiceHealthValidationOptions, ...options };
  const issues: ValidationIssue[] = [];

  const validStatuses: ServiceHealthStatus[] = ["READY", "DEGRADED", "FAILED"];
  if (!validStatuses.includes(snapshot.status)) {
    issues.push({
      field: "status",
      message: "Status must be READY, DEGRADED, or FAILED"
    });
  }

  if (snapshot.uptimeSeconds < 0) {
    issues.push({
      field: "uptimeSeconds",
      message: "Uptime must be a non-negative number"
    });
  }

  if (snapshot.activeRequests < 0) {
    issues.push({
      field: "activeRequests",
      message: "Active requests must not be negative"
    });
  }

  if (snapshot.lastWhitelistReloadedAt && !isIsoTimestamp(snapshot.lastWhitelistReloadedAt)) {
    issues.push({
      field: "lastWhitelistReloadedAt",
      message: "Last whitelist reloaded at must be an ISO 8601 timestamp"
    });
  }

  if (!Array.isArray(snapshot.errors)) {
    issues.push({
      field: "errors",
      message: "Errors must be an array"
    });
  } else {
    if (snapshot.errors.length > appliedOptions.errorListLimit) {
      issues.push({
        field: "errors",
        message: `Errors list must not contain more than ${appliedOptions.errorListLimit} items`
      });
    }
    if (snapshot.errors.some((entry) => entry.trim().length === 0)) {
      issues.push({
        field: "errors",
        message: "Errors must not include blank messages"
      });
    }
  }

  return issues;
}

function isUuid(value: string): boolean {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/.test(value);
}

function isIsoTimestamp(value: string): boolean {
  if (typeof value !== "string") {
    return false;
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return false;
  }
  return new Date(value).toISOString() === value;
}
