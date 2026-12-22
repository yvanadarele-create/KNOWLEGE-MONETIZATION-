/**
 * The error vocabulary the HTTP layer understands.
 *
 * Two rules, both enforced here rather than remembered at each call site:
 *   1. An error that reaches a customer carries a stable `code` and a message
 *      written for them. Anything else becomes a generic 500 with an id they
 *      can quote, while the detail stays in the log.
 *   2. Nothing in `details` is free-form server state — it is validation
 *      feedback only.
 */

/** Any error that knows its HTTP status and a stable code. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const isAppError = (e: unknown): e is AppError => e instanceof AppError;

export class ApiError extends AppError {
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message, code, status, details ?? null);
    this.name = "ApiError";
  }
}

export class BadRequest extends ApiError {
  constructor(message: string, details?: unknown) {
    super(400, "bad_request", message, details);
  }
}
export class ValidationFailed extends ApiError {
  constructor(details: unknown) {
    super(422, "validation_failed", "The request body did not validate.", details);
  }
}
export class Unauthorized extends ApiError {
  constructor(message = "Authentication required.") {
    super(401, "unauthorized", message);
  }
}
export class Forbidden extends ApiError {
  constructor(message = "You do not have access to this resource.") {
    super(403, "forbidden", message);
  }
}
export class NotFound extends ApiError {
  constructor(message = "Not found.") {
    super(404, "not_found", message);
  }
}
export class Conflict extends ApiError {
  constructor(message: string, details?: unknown) {
    super(409, "conflict", message, details);
  }
}

/**
 * The upload is larger than the service will read.
 *
 * 413 rather than 400, because the request is well formed and the caller's
 * only useful response is to send something smaller — which a 400 does not
 * tell them.
 */
export class PayloadTooLarge extends ApiError {
  constructor(message: string) {
    super(413, "payload_too_large", message);
  }
}

/**
 * The endpoint exists, the request is valid, and the capability is not built.
 *
 * Deliberately a distinct code. Adam can read images and cannot yet read
 * video, audio or a claim, and a customer asking for one of those deserves to
 * know that the answer is "not built yet" rather than "you did it wrong" —
 * and must never be handed an invented verdict instead.
 */
export class NotImplemented extends ApiError {
  constructor(message: string, details?: unknown) {
    super(501, "not_implemented", message, details);
  }
}
export class TooManyRequests extends ApiError {
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(429, "rate_limited", "Too many requests. Try again shortly.");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ServiceUnavailable extends ApiError {
  constructor(message = "Temporarily unavailable.") {
    super(503, "service_unavailable", message);
  }
}
