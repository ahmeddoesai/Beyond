import {
  API_PREFIX, AdminDisableAi, ChatRequest, CreateRequest, SCHEMA_VERSION, TranscribeRequest, VisionRequest, type UsageResponse,
} from "@beyond/shared";
import { z } from "zod";
import { adaptionProvider } from "./adaption.ts";
import { handleCommunity } from "./community/index.ts";
import { runAi, runTranscribe, withFallback, type AiRequest, type LedgerClient, type Provider } from "./ai.ts";
import { HttpError, apiError, json, readBody, safeEqual } from "./http.ts";
import type { Bucket } from "./ledger.ts";
import type { LedgerObject } from "./ledger-object.ts";
import { guestSession, ipBucket } from "./session.ts";
import { DEFAULT_MODEL, workersAiProvider } from "./workersai.ts";

export { LedgerObject } from "./ledger-object.ts";

export interface Env {
  /** Runtime switches. Key "ai_disabled" = "1" turns all AI endpoints off. */
  CONTROL: KVNamespace;
  LEDGER: DurableObjectNamespace<LedgerObject>;
  /** Secret for signing guest cookies and hashing IPs. Required. */
  SESSION_SECRET: string;
  /** Secret. If unset, admin endpoints are closed. */
  ADMIN_TOKEN?: string;
  /** Daily credit limits (integers as strings). */
  GUEST_DAILY_CREDITS?: string;
  IP_DAILY_CREDITS?: string;
  GLOBAL_DAILY_CREDITS?: string;
  /** Voice transcription and moderation, and the backup for Adaption. */
  AI?: Ai;
  AI_MODEL?: string;
  AI_MODEL_FAST?: string;
  AI_MODEL_VISION?: string;
  AI_MODEL_STT?: string;
  AI_MODEL_GUARD?: string;
  /** Optional JSON override of neuron rates: {"@cf/model": {"input": n, "output": n}} per million tokens. */
  AI_NEURON_RATES?: string;
  /** Main chat, vision and create provider. Requires a URL and model as well as the secret. */
  ADAPTION_API_KEY?: string;
  ADAPTION_BASE_URL?: string;
  ADAPTION_MODEL?: string;
  ADAPTION_VISION_MODEL?: string;
  ADAPTION_FAST_MODEL?: string;
}

const AI_DISABLED_KEY = "ai_disabled";

/** "unlimited" removes a cap; the ledger still records usage. */
function limit(value: string | undefined, fallback: number): number {
  if (value === "unlimited") return Number.MAX_SAFE_INTEGER;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

const Rates = z.record(z.string(), z.strictObject({ input: z.number().positive(), output: z.number().positive(), legacy: z.boolean().optional() }));

function rateOverrides(raw: string | undefined): z.infer<typeof Rates> | undefined {
  if (!raw) return undefined;
  try {
    const r = Rates.safeParse(JSON.parse(raw));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Adaption first when it is configured, so its credits are used; Workers AI answers what Adaption
 * can't take (voice) or refuses before doing work. Either one alone also works; neither = no hosted AI.
 */
export function selectProvider(env: Env): Provider | null {
  let workers: Provider | null = null;
  if (env.AI) {
    const rates = rateOverrides(env.AI_NEURON_RATES);
    workers = workersAiProvider({
      ai: env.AI,
      model: env.AI_MODEL || DEFAULT_MODEL,
      ...(env.AI_MODEL_FAST ? { fastModel: env.AI_MODEL_FAST } : {}),
      ...(env.AI_MODEL_VISION ? { visionModel: env.AI_MODEL_VISION } : {}),
      ...(env.AI_MODEL_STT ? { sttModel: env.AI_MODEL_STT } : {}),
      ...(rates ? { rates } : {}),
    });
  }
  if (!env.ADAPTION_API_KEY || !env.ADAPTION_BASE_URL || !env.ADAPTION_MODEL) return workers;
  const adaption = adaptionProvider({
    apiKey: env.ADAPTION_API_KEY,
    baseUrl: env.ADAPTION_BASE_URL,
    model: env.ADAPTION_MODEL,
    ...(env.ADAPTION_VISION_MODEL ? { visionModel: env.ADAPTION_VISION_MODEL } : {}),
    ...(env.ADAPTION_FAST_MODEL ? { fastModel: env.ADAPTION_FAST_MODEL } : {}),
  });
  return workers ? withFallback(adaption, workers) : adaption;
}

async function aiDisabled(env: Env): Promise<boolean> {
  return (await env.CONTROL.get(AI_DISABLED_KEY)) === "1";
}

function requireAdmin(req: Request, env: Env): void {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!env.ADMIN_TOKEN || !token || !safeEqual(token, env.ADMIN_TOKEN)) {
    throw new HttpError("auth_required", "Admin authorization required.");
  }
}

async function buckets(req: Request, env: Env): Promise<{ list: Bucket[]; setCookie?: string }> {
  if (!env.SESSION_SECRET) throw new HttpError("provider_unavailable", "Server is not configured.");
  const session = await guestSession(req, env.SESSION_SECRET);
  const list: Bucket[] = [
    { key: `guest:${session.id}`, limit: limit(env.GUEST_DAILY_CREDITS, 20) },
    { key: await ipBucket(req, env.SESSION_SECRET), limit: limit(env.IP_DAILY_CREDITS, 60) },
    { key: "global", limit: limit(env.GLOBAL_DAILY_CREDITS, 150) },
  ];
  return session.setCookie ? { list, setCookie: session.setCookie } : { list };
}

function withCookie(res: Response, setCookie: string | undefined): Response {
  if (setCookie) res.headers.append("set-cookie", setCookie);
  return res;
}

export async function handleRequest(req: Request, env: Env, provider: Provider | null, ledger: () => LedgerClient & { usage(b: Bucket): unknown }): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : null;
  if (path === null) return apiError("invalid_input", "Not found.");
  if (path.startsWith("/community/")) {
    const needsModeration = req.method === "POST" && (path === "/community/creations" || path === "/community/scores");
    if (needsModeration && await aiDisabled(env)) return apiError("provider_unavailable", "Sharing is paused while AI is turned off.");
    return handleCommunity(req, env, path);
  }
  const route = `${req.method} ${path}`;

  switch (route) {
    case "GET /health":
      return json({ schemaVersion: SCHEMA_VERSION, ok: true });

    case "POST /ai/chat":
    case "POST /ai/vision":
    case "POST /ai/create":
    case "POST /ai/transcribe": {
      const aiReq: AiRequest | { endpoint: "transcribe"; body: TranscribeRequest } =
        path === "/ai/chat" ? { endpoint: "chat", body: await readBody(req, ChatRequest) }
        : path === "/ai/vision" ? { endpoint: "vision", body: await readBody(req, VisionRequest) }
        : path === "/ai/transcribe" ? { endpoint: "transcribe", body: await readBody(req, TranscribeRequest) }
        : { endpoint: "create", body: await readBody(req, CreateRequest) };
      const { requestId } = aiReq.body;
      if (await aiDisabled(env)) return apiError("provider_unavailable", "AI is temporarily turned off.", requestId);
      if (!provider) return apiError("provider_unavailable", "Hosted AI is not available. Use the on-device assistant.", requestId);
      const b = await buckets(req, env);
      try {
        const body = aiReq.endpoint === "transcribe"
          ? await runTranscribe(aiReq.body, provider, ledger(), b.list, req.signal)
          : await runAi(aiReq, provider, ledger(), b.list, req.signal);
        return withCookie(json(body), b.setCookie);
      } catch (err) {
        if (err instanceof HttpError) return withCookie(apiError(err.code, err.message, requestId), b.setCookie);
        throw err;
      }
    }

    case "GET /usage": {
      const b = await buckets(req, env);
      const u = (await ledger().usage(b.list[0]!)) as { used: number; remaining: number; resetsAt: string };
      const body: UsageResponse = {
        schemaVersion: SCHEMA_VERSION,
        aiEnabled: provider !== null && !(await aiDisabled(env)),
        allowance: b.list[0]!.limit,
        used: u.used,
        remaining: u.remaining,
        resetsAt: u.resetsAt,
      };
      return withCookie(json(body), b.setCookie);
    }

    case "GET /workspace":
    case "PUT /workspace":
      return apiError("auth_required", "Cloud sync needs an account, which is not available yet.");

    case "POST /admin/disable-ai": {
      requireAdmin(req, env);
      const body = await readBody(req, AdminDisableAi);
      if (body.disabled) await env.CONTROL.put(AI_DISABLED_KEY, "1");
      else await env.CONTROL.delete(AI_DISABLED_KEY);
      // Audit metadata only, no content.
      console.log(JSON.stringify({ event: "admin.disable_ai", disabled: body.disabled, reason: body.reason, at: new Date().toISOString() }));
      return json({ schemaVersion: SCHEMA_VERSION, aiDisabled: body.disabled });
    }

    default:
      return apiError("invalid_input", "Not found.");
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(req, env, selectProvider(env), () => env.LEDGER.getByName("global"));
    } catch (err) {
      if (err instanceof HttpError) return apiError(err.code, err.message);
      console.error(JSON.stringify({ event: "unhandled", name: (err as Error)?.name }));
      return apiError("provider_unavailable", "Something went wrong. Please try again.");
    }
  },
} satisfies ExportedHandler<Env>;
