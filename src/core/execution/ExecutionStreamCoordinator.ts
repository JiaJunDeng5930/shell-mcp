import type { Response } from "express";

import type { CommandExecutionEvent } from "@src/core/execution/types";

export class ExecutionStreamCoordinator {
  private readonly listeners = new Map<string, Set<Response>>();

  public register(requestId: string, response: Response): void {
    response.setHeader("Content-Type", "text/event-stream");
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("Connection", "keep-alive");
    response.flushHeaders?.();

    const existing = this.listeners.get(requestId) ?? new Set<Response>();
    existing.add(response);
    this.listeners.set(requestId, existing);

    response.on("close", () => {
      this.detach(requestId, response);
    });

    response.on("error", () => {
      this.detach(requestId, response);
    });
  }

  public publish(event: CommandExecutionEvent): void {
    const subscribers = this.listeners.get(event.requestId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const serialized = JSON.stringify(event);
    for (const subscriber of subscribers) {
      subscriber.write(`data: ${serialized}\n\n`);
    }

    if (this.isTerminalEvent(event)) {
      for (const subscriber of subscribers) {
        subscriber.end();
      }
      this.listeners.delete(event.requestId);
    }
  }

  private isTerminalEvent(event: CommandExecutionEvent): boolean {
    if (event.channel !== "status") {
      return false;
    }
    const normalized = event.payload.toUpperCase();
    return ["SUCCEEDED", "FAILED", "REJECTED", "TIMEOUT", "INTERRUPTED"].includes(normalized);
  }

  private detach(requestId: string, response: Response): void {
    const subscribers = this.listeners.get(requestId);
    if (!subscribers) {
      return;
    }
    subscribers.delete(response);
    if (subscribers.size === 0) {
      this.listeners.delete(requestId);
    }
  }
}
