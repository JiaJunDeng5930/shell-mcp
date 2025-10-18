import type { CommandExecutionResult } from "@src/core/domain/command-models";

export type { CommandExecutionResult };

export type CommandExecutionEventChannel = "stdout" | "stderr" | "status";

export type CommandExecutionEvent = {
  requestId: string;
  sequence: number;
  channel: CommandExecutionEventChannel;
  payload: string;
};

export type CommandExecutionHandlers = {
  onEvent?: (event: CommandExecutionEvent) => void;
};

export type ExecutionLifecycleHook = {
  beforeStart?: () => Promise<void> | void;
  afterComplete?: (result: CommandExecutionResult) => Promise<void> | void;
};
