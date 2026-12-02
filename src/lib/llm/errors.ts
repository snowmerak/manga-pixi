/** Base error class for all LLM service and adapter errors. */
export class LlmError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Raised when LLM provider configuration or API key resolution fails. */
export class LlmConfigError extends LlmError {}

/** Raised when an upstream LLM provider returns a non-2xx HTTP response or invalid payload. */
export class LlmApiError extends LlmError {
  readonly status: number;
  readonly code: string | number;
  readonly providerId: string;

  constructor(
    params: {
      providerId: string;
      status: number;
      code: string | number;
      message: string;
    },
    options?: ErrorOptions,
  ) {
    super(params.message, options);
    this.providerId = params.providerId;
    this.status = params.status;
    this.code = params.code;
  }
}
