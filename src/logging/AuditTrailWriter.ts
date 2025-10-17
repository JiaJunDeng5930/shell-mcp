import path from "node:path";

import type { AuditTrailEntry } from "@src/core/domain/system-models";

export type AuditTrailWriteContext = {
  baseDirectory: string;
};

export type AuditTrailWriteResult = {
  record: string;
  logFilePath: string;
};

export interface AuditTrailWriter {
  append(entry: AuditTrailEntry): Promise<AuditTrailWriteResult>;
  flush(): Promise<void>;
}

export function formatAuditTrailEntry(entry: AuditTrailEntry): string {
  const serialized = {
    ...entry,
    emittedAt: new Date().toISOString()
  };
  return `${JSON.stringify(serialized)}\n`;
}

export function deriveAuditLogFilePath(baseDirectory: string, occurredAt: Date, requestId: string): string {
  const dateDirectory = occurredAt.toISOString().slice(0, 10);
  const safeRequestId = sanitizeRequestIdentifier(requestId);
  return path.join(baseDirectory, dateDirectory, `${safeRequestId}.log`);
}

function sanitizeRequestIdentifier(identifier: string): string {
  const sanitized = identifier.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+/, "").replace(/_+$/, "");
  return sanitized.length > 0 ? sanitized : "unknown-request";
}
