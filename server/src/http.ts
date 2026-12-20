import { SCHEMA_VERSION, type ApiError, type ErrorCode } from "@beyond/shared";
import type { z } from "zod";

export const MAX_BODY_BYTES = 3 * 1024 * 1024; // vision image (2 MB as base64) plus JSON overhead

const STATUS: Record<ErrorCode, number> = {
  invalid_input: 400,
  auth_required: 401,
  blocked_action: 403,
  quota_exceeded: 429,
  cancelled: 499,
  provider_unavailable: 503,
  unsupported_device: 501,
  timeout: 504,
};

const RETRYABLE: ReadonlySet<ErrorCode> = new Set(["provider_unavailable", "timeout"]);

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

/** Builds the stable error envelope. `message` must be safe to show users. */
export function apiError(code: ErrorCode, message: string, requestId: string = crypto.randomUUID()): Response {
  const body: ApiError = { requestId, schemaVersion: SCHEMA_VERSION, error: { code, message, retryable: RETRYABLE.has(code) } };
  return json(body, STATUS[code]);
}

export class HttpError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
  }
}

/** Reads and validates a JSON body, enforcing a size cap before parsing. */
export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) {
    throw new HttpError("invalid_input", "Expected application/json.");
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new HttpError("invalid_input", "Request too large.");
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new HttpError("invalid_input", "Request too large.");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new HttpError("invalid_input", "Malformed JSON.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    // Paths only, no values: never echo user content back in errors or logs.
    const where = parsed.error.issues.slice(0, 5).map((i) => i.path.join(".") || "(root)").join(", ");
    throw new HttpError("invalid_input", `Invalid request at: ${where}`);
  }
  return parsed.data;
}

/** Constant-time comparison for secrets. */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}
