import type { ErrorCode } from "./schemas.ts";

export class ApiError extends Error {
  readonly code: ErrorCode | "network";
  constructor(code: ErrorCode | "network") {
    super(code);
    this.name = "ApiError";
    this.code = code;
  }
}
