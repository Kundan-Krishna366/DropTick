export type ErrorDetail = Record<string, unknown>;

export class ApplicationError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: ErrorDetail[];

  constructor(
    message: string,
    code: string,
    statusCode: number,
    details?: ErrorDetail[],
  ) {
    super(message);
    this.name = "ApplicationError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}
