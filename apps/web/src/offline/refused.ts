import { ApiError } from "@app/api-contract";

/** The work is gone, for instance: sending it again would give the same answer. */
export const isRefused = (error: unknown) =>
  error instanceof ApiError && ["notFound", "request.invalid", "account.forbidden"].includes(error.code);
