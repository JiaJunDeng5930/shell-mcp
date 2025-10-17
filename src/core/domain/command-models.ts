export type ParameterConstraint = {
  allowedValues?: string[];
  pattern?: string;
  description?: string;
};

export type ParameterConstraintsMap = Record<string, ParameterConstraint>;

export type CommandWhitelistEntry = {
  id: string;
  executable: string;
  argumentsTemplate: string[];
  parameterConstraints?: ParameterConstraintsMap;
  workingDirectory?: string;
  enabled: boolean;
};

export type CommandExecutionRequest = {
  requestId: string;
  commandId: string;
  resolvedArguments: string[];
  requestedAt: string;
  requestedBy: string;
  timeoutSeconds: number;
};

export type CommandExecutionStatus =
  | "SUCCEEDED"
  | "FAILED"
  | "REJECTED"
  | "TIMEOUT"
  | "INTERRUPTED";

export type CommandExecutionResult = {
  requestId: string;
  status: CommandExecutionStatus;
  stdoutChunks: string[];
  stderrChunks: string[];
  exitCode?: number;
  finishedAt: string;
  auditReference: string;
  timeoutThresholdSeconds?: number;
  rejectionReason?: string;
};

export type ValidationIssue = {
  field: string;
  message: string;
};

export type CommandWhitelistValidationOptions = {
  disallowPathDelimiter?: boolean;
  placeholderSyntax?: RegExp;
};

const defaultWhitelistValidationOptions: Required<CommandWhitelistValidationOptions> = {
  disallowPathDelimiter: true,
  placeholderSyntax: /\{\{\s*([a-zA-Z][a-zA-Z0-9_-]*)\s*\}\}/g
};

export function validateCommandWhitelistEntry(
  entry: CommandWhitelistEntry,
  options: CommandWhitelistValidationOptions = {}
): ValidationIssue[] {
  const appliedOptions = { ...defaultWhitelistValidationOptions, ...options };
  const issues: ValidationIssue[] = [];

  if (!/^[a-z]+(-[a-z]+)*$/.test(entry.id)) {
    issues.push({
      field: "id",
      message: "Id must be lowercase kebab-case English words"
    });
  }

  if (entry.executable.trim().length === 0) {
    issues.push({
      field: "executable",
      message: "Executable must not be empty"
    });
  } else if (
    appliedOptions.disallowPathDelimiter &&
    (entry.executable.includes("/") || entry.executable.includes("\\"))
  ) {
    issues.push({
      field: "executable",
      message: "Executable must not contain path separators"
    });
  }

  if (!Array.isArray(entry.argumentsTemplate) || entry.argumentsTemplate.length === 0) {
    issues.push({
      field: "argumentsTemplate",
      message: "Arguments template must contain at least one entry"
    });
  } else if (entry.argumentsTemplate.some((argument) => argument.trim().length === 0)) {
    issues.push({
      field: "argumentsTemplate",
      message: "Arguments template must not contain blank entries"
    });
  }

  const placeholderNames = extractPlaceholderNames(entry.argumentsTemplate, appliedOptions.placeholderSyntax);

  if (placeholderNames.size > 0) {
    if (!entry.parameterConstraints) {
      issues.push({
        field: "parameterConstraints",
        message: "Parameter constraints must cover every placeholder"
      });
    }
  }

  if (entry.parameterConstraints) {
    const definedConstraintNames = new Set(Object.keys(entry.parameterConstraints));
    const missingConstraints = [...placeholderNames].filter((placeholder) => !definedConstraintNames.has(placeholder));
    if (missingConstraints.length > 0) {
      issues.push({
        field: "parameterConstraints",
        message: `Missing constraints for placeholders: ${missingConstraints.join(", ")}`
      });
    }

    const extraConstraints = [...definedConstraintNames].filter((constraint) => !placeholderNames.has(constraint));
    if (extraConstraints.length > 0) {
      issues.push({
        field: "parameterConstraints",
        message: `Constraints provided for unknown placeholders: ${extraConstraints.join(", ")}`
      });
    }

    for (const [constraintName, constraint] of Object.entries(entry.parameterConstraints)) {
      if (
        constraint.allowedValues &&
        (!Array.isArray(constraint.allowedValues) || constraint.allowedValues.length === 0)
      ) {
        issues.push({
          field: `parameterConstraints.${constraintName}`,
          message: "Allowed values must contain at least one item"
        });
      }

      if (constraint.pattern) {
        try {
          // eslint-disable-next-line no-new
          new RegExp(constraint.pattern);
        } catch {
          issues.push({
            field: `parameterConstraints.${constraintName}`,
            message: "Pattern must be a valid regular expression"
          });
        }
      }

      if (!constraint.allowedValues && !constraint.pattern) {
        issues.push({
          field: `parameterConstraints.${constraintName}`,
          message: "Constraint must define allowedValues or pattern"
        });
      }
    }
  }

  if (typeof entry.enabled !== "boolean") {
    issues.push({
      field: "enabled",
      message: "Enabled flag must be a boolean"
    });
  }

  if (entry.workingDirectory && entry.workingDirectory.trim().length === 0) {
    issues.push({
      field: "workingDirectory",
      message: "Working directory must not be blank"
    });
  }

  return issues;
}

export type CommandExecutionRequestValidationOptions = {
  commandId?: string;
  timeoutLimitSeconds: number;
  minimumTimeoutSeconds: number;
};

export function validateCommandExecutionRequest(
  request: CommandExecutionRequest,
  options: CommandExecutionRequestValidationOptions
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!isUuid(request.requestId)) {
    issues.push({
      field: "requestId",
      message: "Request id must be a valid UUID"
    });
  }

  if (options.commandId && request.commandId !== options.commandId) {
    issues.push({
      field: "commandId",
      message: "Command id must reference an enabled whitelist entry"
    });
  }

  if (!Array.isArray(request.resolvedArguments) || request.resolvedArguments.length === 0) {
    issues.push({
      field: "resolvedArguments",
      message: "Resolved arguments must not be empty"
    });
  }

  if (!isIsoTimestamp(request.requestedAt)) {
    issues.push({
      field: "requestedAt",
      message: "Requested at must be an ISO 8601 timestamp"
    });
  }

  if (request.requestedBy.trim().length === 0) {
    issues.push({
      field: "requestedBy",
      message: "Requested by must not be blank"
    });
  }

  if (Number.isNaN(request.timeoutSeconds)) {
    issues.push({
      field: "timeoutSeconds",
      message: "Timeout must be a number"
    });
  } else {
    if (request.timeoutSeconds < options.minimumTimeoutSeconds) {
      issues.push({
        field: "timeoutSeconds",
        message: `Timeout must be at least ${options.minimumTimeoutSeconds} seconds`
      });
    }

    if (request.timeoutSeconds > options.timeoutLimitSeconds) {
      issues.push({
        field: "timeoutSeconds",
        message: `Timeout must not exceed ${options.timeoutLimitSeconds} seconds`
      });
    }
  }

  return issues;
}

export type CommandExecutionResultValidationOptions = {
  outputLimitBytes: number;
};

const validStatuses: CommandExecutionStatus[] = [
  "SUCCEEDED",
  "FAILED",
  "REJECTED",
  "TIMEOUT",
  "INTERRUPTED"
];

export function validateCommandExecutionResult(
  result: CommandExecutionResult,
  options: CommandExecutionResultValidationOptions
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!isUuid(result.requestId)) {
    issues.push({
      field: "requestId",
      message: "Request id must be a valid UUID"
    });
  }

  if (!validStatuses.includes(result.status)) {
    issues.push({
      field: "status",
      message: "Status must be a supported command execution status"
    });
  }

  if (!Array.isArray(result.stdoutChunks) || !Array.isArray(result.stderrChunks)) {
    issues.push({
      field: "stdoutChunks",
      message: "Output chunks must be arrays"
    });
  } else {
    const totalBytes = computeTotalBytes(result.stdoutChunks) + computeTotalBytes(result.stderrChunks);
    if (totalBytes > options.outputLimitBytes) {
      issues.push({
        field: "stdoutChunks",
        message: "Combined output exceeds configured limit"
      });
    }
  }

  if (!isIsoTimestamp(result.finishedAt)) {
    issues.push({
      field: "finishedAt",
      message: "Finished at must be an ISO 8601 timestamp"
    });
  }

  if (result.auditReference.trim().length === 0) {
    issues.push({
      field: "auditReference",
      message: "Audit reference must not be blank"
    });
  }

  if (result.status === "REJECTED") {
    if (typeof result.exitCode !== "undefined") {
      issues.push({
        field: "exitCode",
        message: "Rejected execution must not include an exit code"
      });
    }
    if (!result.rejectionReason) {
      issues.push({
        field: "rejectionReason",
        message: "Rejected execution must include a rejection reason"
      });
    }
  } else {
    if (typeof result.exitCode !== "number") {
      issues.push({
        field: "exitCode",
        message: "Execution result must include an exit code when not rejected"
      });
    } else if (result.status === "SUCCEEDED" && result.exitCode !== 0) {
      issues.push({
        field: "exitCode",
        message: "Successful execution must have exit code 0"
      });
    }
  }

  if (result.status === "TIMEOUT" && typeof result.timeoutThresholdSeconds !== "number") {
    issues.push({
      field: "timeoutThresholdSeconds",
      message: "Timeout execution must record the threshold seconds"
    });
  }

  return issues;
}

function extractPlaceholderNames(argumentsTemplate: string[], placeholderSyntax: RegExp): Set<string> {
  const placeholders = new Set<string>();
  for (const argument of argumentsTemplate) {
    const matches = argument.matchAll(placeholderSyntax);
    for (const match of matches) {
      const placeholderName = match[1];
      if (placeholderName) {
        placeholders.add(placeholderName.trim());
      }
    }
  }
  return placeholders;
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

function computeTotalBytes(chunks: string[]): number {
  return chunks.reduce((accumulator, chunk) => accumulator + Buffer.byteLength(chunk, "utf8"), 0);
}
