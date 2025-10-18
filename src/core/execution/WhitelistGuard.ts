import { randomUUID } from "node:crypto";

import {
  type CommandExecutionRequest,
  type CommandWhitelistEntry,
  type ParameterConstraint,
  type ParameterConstraintsMap,
  validateCommandExecutionRequest
} from "@src/core/domain/command-models";
import { createMcpError } from "@src/core/errors/mcp-error";

export type WhitelistGuardDependencies = {
  whitelistRepository: {
    getEntry: (commandId: string) => CommandWhitelistEntry | undefined;
  };
  requestIdGenerator?: () => string;
  clock?: () => Date;
  minimumTimeoutSeconds?: number;
  maximumTimeoutSeconds?: number;
};

export type AuthorizeExecutionInput = {
  commandId: string;
  arguments: string[];
  requestedBy: string;
  timeoutSeconds: number;
};

export type AuthorizedExecution = {
  entry: CommandWhitelistEntry;
  request: CommandExecutionRequest;
};

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z][a-zA-Z0-9_-]*)\s*\}\}/g;

export class WhitelistGuard {
  private readonly requestIdGenerator: () => string;

  private readonly clock: () => Date;

  private readonly minimumTimeoutSeconds: number;

  private readonly maximumTimeoutSeconds: number;

  constructor(private readonly dependencies: WhitelistGuardDependencies) {
    this.requestIdGenerator = dependencies.requestIdGenerator ?? randomUUID;
    this.clock = dependencies.clock ?? (() => new Date());
    this.minimumTimeoutSeconds = dependencies.minimumTimeoutSeconds ?? 1;
    this.maximumTimeoutSeconds = dependencies.maximumTimeoutSeconds ?? 300;
  }

  public async authorizeExecution(input: AuthorizeExecutionInput): Promise<AuthorizedExecution> {
    const normalizedRequestedBy = input.requestedBy?.trim();
    if (!normalizedRequestedBy) {
      throw createMcpError("INVALID_REQUEST_SCHEMA", {
        reason: "requestedBy must be provided"
      });
    }

    const entry = this.dependencies.whitelistRepository.getEntry(input.commandId);

    if (!entry) {
      throw createMcpError("COMMAND_REJECTED", {
        commandId: input.commandId,
        reason: "Command is not present in whitelist"
      });
    }

    if (!entry.enabled) {
      throw createMcpError("COMMAND_REJECTED", {
        commandId: input.commandId,
        reason: "Command is currently disabled"
      });
    }

    const resolvedArguments = this.validateAndResolveArguments(entry, input.arguments);
    const timeoutSeconds = this.normalizeTimeout(input.timeoutSeconds);

    const request: CommandExecutionRequest = {
      requestId: this.requestIdGenerator(),
      commandId: entry.id,
      resolvedArguments,
      requestedAt: this.clock().toISOString(),
      requestedBy: normalizedRequestedBy,
      timeoutSeconds
    };

    const issues = validateCommandExecutionRequest(request, {
      commandId: entry.id,
      minimumTimeoutSeconds: this.minimumTimeoutSeconds,
      timeoutLimitSeconds: this.maximumTimeoutSeconds
    });

    if (issues.length > 0) {
      const issueSummary = issues.map((issue) => `${issue.field}: ${issue.message}`).join("; ");
      throw createMcpError("INVALID_REQUEST_SCHEMA", {
        reason: issueSummary
      });
    }

    return { entry, request };
  }

  private normalizeTimeout(requestedTimeout: number): number {
    if (!Number.isFinite(requestedTimeout)) {
      return this.minimumTimeoutSeconds;
    }

    if (requestedTimeout < this.minimumTimeoutSeconds) {
      return this.minimumTimeoutSeconds;
    }

    if (requestedTimeout > this.maximumTimeoutSeconds) {
      return this.maximumTimeoutSeconds;
    }

    return Math.trunc(requestedTimeout);
  }

  private validateAndResolveArguments(entry: CommandWhitelistEntry, providedArguments: string[]): string[] {
    if (providedArguments.length !== entry.argumentsTemplate.length) {
      throw createMcpError("COMMAND_REJECTED", {
        commandId: entry.id,
        reason: "Argument count does not match whitelist template"
      });
    }

    const resolvedArguments: string[] = [];

    for (let index = 0; index < entry.argumentsTemplate.length; index += 1) {
      const templateArgument = entry.argumentsTemplate[index] ?? "";
      const providedArgument = providedArguments[index] ?? "";

      const { placeholders, regex } = this.compileTemplate(templateArgument);

      if (placeholders.length === 0) {
        if (templateArgument !== providedArgument) {
          throw createMcpError("COMMAND_REJECTED", {
            commandId: entry.id,
            reason: `Argument ${index} must equal '${templateArgument}'`
          });
        }
        resolvedArguments.push(providedArgument);
        continue;
      }

      const match = providedArgument.match(regex);
      if (!match) {
        throw createMcpError("COMMAND_REJECTED", {
          commandId: entry.id,
          reason: `Argument ${index} does not match required pattern`
        });
      }

      const capturedValues = match.slice(1);
      const constraints = entry.parameterConstraints ?? ({} as ParameterConstraintsMap);

      capturedValues.forEach((value, captureIndex) => {
        const placeholderName = placeholders[captureIndex];
        const constraint = constraints[placeholderName ?? ""];
        this.enforceConstraint(entry, placeholderName ?? "", value, constraint);
      });

      resolvedArguments.push(providedArgument);
    }

    return resolvedArguments;
  }

  private compileTemplate(template: string): {
    placeholders: string[];
    regex: RegExp;
  } {
    const placeholders: string[] = [];
    let pattern = "^";
    let lastIndex = 0;

    const matcher = template.matchAll(PLACEHOLDER_PATTERN);

    for (const match of matcher) {
      const placeholder = match[1];
      if (typeof placeholder !== "string" || placeholder.trim().length === 0) {
        continue;
      }
      const start = match.index ?? 0;
      const end = start + match[0].length;

      pattern += escapeForRegex(template.slice(lastIndex, start));
      pattern += "(.+?)";
      placeholders.push(placeholder.trim());
      lastIndex = end;
    }

    pattern += escapeForRegex(template.slice(lastIndex));
    pattern += "$";

    return {
      placeholders,
      regex: new RegExp(pattern)
    };
  }

  private enforceConstraint(
    entry: CommandWhitelistEntry,
    placeholderName: string,
    value: string,
    constraint: ParameterConstraint | undefined
  ): void {
    if (!constraint) {
      throw createMcpError("COMMAND_REJECTED", {
        commandId: entry.id,
        reason: `Missing constraint for placeholder '${placeholderName}'`
      });
    }

    if (constraint.allowedValues && !constraint.allowedValues.includes(value)) {
      throw createMcpError("COMMAND_REJECTED", {
        commandId: entry.id,
        reason: `Value '${value}' is not permitted for '${placeholderName}'`
      });
    }

    if (constraint.pattern) {
      let regex: RegExp;
      try {
        regex = new RegExp(constraint.pattern);
      } catch (error) {
        throw createMcpError("COMMAND_REJECTED", {
          commandId: entry.id,
          reason: `Invalid constraint pattern for '${placeholderName}'`
        });
      }

      if (!regex.test(value)) {
        throw createMcpError("COMMAND_REJECTED", {
          commandId: entry.id,
          reason: `Value '${value}' does not satisfy constraint for '${placeholderName}'`
        });
      }
    }
  }
}

function escapeForRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
