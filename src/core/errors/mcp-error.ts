export type McpErrorCode =
  | "WHITELIST_ENTRY_MISSING"
  | "WHITELIST_ENTRY_DISABLED"
  | "WHITELIST_LOAD_FAILED"
  | "COMMAND_REJECTED"
  | "COMMAND_TIMEOUT"
  | "COMMAND_EXECUTION_FAILED"
  | "AUDIT_LOG_WRITE_FAILED"
  | "INVALID_REQUEST_SCHEMA"
  | "INTERNAL_FAILURE";

export type McpErrorDetails = Record<string, unknown>;

export type McpErrorMetadata = Record<string, unknown> | undefined;

export class McpError extends Error {
  public readonly code: McpErrorCode;

  public readonly details: McpErrorDetails;

  public readonly metadata: McpErrorMetadata;

  constructor(code: McpErrorCode, message: string, details: McpErrorDetails, metadata?: McpErrorMetadata) {
    super(message);
    this.code = code;
    this.details = details;
    this.metadata = metadata;
  }
}

type MessageTemplate = {
  template: string;
};

const errorMessageTemplates: Record<McpErrorCode, MessageTemplate> = {
  WHITELIST_ENTRY_MISSING: {
    template: "Whitelist entry '{{entryId}}' is not present"
  },
  WHITELIST_ENTRY_DISABLED: {
    template: "Whitelist entry '{{entryId}}' is disabled"
  },
  WHITELIST_LOAD_FAILED: {
    template: "Whitelist configuration could not be loaded: {{reason}}"
  },
  COMMAND_REJECTED: {
    template: "Command '{{commandId}}' was rejected: {{reason}}"
  },
  COMMAND_TIMEOUT: {
    template: "Command '{{commandId}}' exceeded timeout threshold ({{timeoutSeconds}}s)"
  },
  COMMAND_EXECUTION_FAILED: {
    template: "Command '{{commandId}}' failed with exit code {{exitCode}}"
  },
  AUDIT_LOG_WRITE_FAILED: {
    template: "Failed to write audit log: {{reason}}"
  },
  INVALID_REQUEST_SCHEMA: {
    template: "Request payload is invalid: {{reason}}"
  },
  INTERNAL_FAILURE: {
    template: "Internal failure: {{reason}}"
  }
};

export type McpErrorContext = {
  metadata?: McpErrorMetadata;
} & McpErrorDetails;

export function createMcpError(code: McpErrorCode, context: McpErrorContext): McpError {
  const { metadata, ...details } = context;
  const template = errorMessageTemplates[code];
  const message = formatMessage(template.template, details);

  return new McpError(code, message, details, metadata);
}

export function serializeMcpError(error: McpError): {
  code: McpErrorCode;
  message: string;
  details: McpErrorDetails;
  metadata: McpErrorMetadata;
} {
  return {
    code: error.code,
    message: error.message,
    details: error.details,
    metadata: error.metadata
  };
}

export function isMcpError(error: unknown): error is McpError {
  return error instanceof McpError;
}

function formatMessage(template: string, details: McpErrorDetails): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(details, key)) {
      const value = details[key];
      if (value === undefined || value === null) {
        return match;
      }
      return String(value);
    }
    return match;
  });
}
