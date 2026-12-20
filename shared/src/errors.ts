import { z } from "zod";
import { RequestId, SchemaVersion } from "./common.ts";

export const ErrorCode = z.enum([
  "invalid_input",
  "auth_required",
  "quota_exceeded",
  "provider_unavailable",
  "unsupported_device",
  "timeout",
  "cancelled",
  "blocked_action",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** Every non-2xx API response has this body. `message` is safe to show users; it never holds provider internals. */
export const ApiError = z.strictObject({
  requestId: RequestId,
  schemaVersion: SchemaVersion,
  error: z.strictObject({
    code: ErrorCode,
    message: z.string().max(500),
    retryable: z.boolean(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;
