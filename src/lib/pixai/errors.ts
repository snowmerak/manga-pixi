import type { PixaiErrorPayload, PixaiTask } from "./types";

/** Base error class for all PixAI client failures. */
export class PixaiError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Raised when client configuration (such as PIXAI_API_KEY) is missing or invalid. */
export class PixaiConfigError extends PixaiError {}

/** Raised when PixAI returns a non-2xx HTTP response. */
export class PixaiApiError extends PixaiError {
  readonly status: number;
  readonly code: string | number;
  readonly data?: Record<string, unknown>;
  readonly defined?: boolean;

  constructor(payload: PixaiErrorPayload & { status: number }, options?: ErrorOptions) {
    super(payload.message, options);
    this.status = payload.status;
    this.code = payload.code;
    this.data = payload.data;
    this.defined = payload.defined;
  }
}

/** Raised when an asynchronous PixAI generation task finishes with failed or cancelled status. */
export class PixaiTaskError extends PixaiError {
  readonly task: PixaiTask;
  readonly reason: string;

  constructor(task: PixaiTask, options?: ErrorOptions) {
    const reason =
      task.taskStatusMsgI18n?.defaultMessage ??
      `Task ${task.id} ended with status "${task.status}"`;
    super(reason, options);
    this.task = task;
    this.reason = reason;
  }
}

/** Raised when polling a PixAI task exceeds the configured timeout. */
export class PixaiTimeoutError extends PixaiError {
  readonly taskId: string;
  readonly timeoutMs: number;
  readonly lastTask?: PixaiTask;

  constructor(taskId: string, timeoutMs: number, lastTask?: PixaiTask) {
    super(`Timed out waiting for PixAI task ${taskId} after ${timeoutMs}ms`);
    this.taskId = taskId;
    this.timeoutMs = timeoutMs;
    this.lastTask = lastTask;
  }
}
