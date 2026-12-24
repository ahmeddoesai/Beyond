import {
  Action, Artifact, SCHEMA_VERSION,
  type AiMode, type AiResponse, type ChatRequest, type CreateRequest, type TranscribeRequest, type TranscribeResponse, type VisionRequest,
} from "@beyond/shared";
import { HttpError } from "./http.ts";
import type { Bucket, ReserveResult } from "./ledger.ts";

export type AiRequest =
  | { endpoint: "chat"; body: ChatRequest }
  | { endpoint: "vision"; body: VisionRequest }
  | { endpoint: "create"; body: CreateRequest };

/** Raw provider output. Treated as untrusted: actions and artifacts are re-validated before use. */
export interface ProviderResult {
  text: string;
  actions?: unknown[];
  artifacts?: unknown[];
  /** Credits the provider actually charged, if it reports them. null = unknown. */
  creditsUsed: number | null;
  /** Which engine answered, when a provider can hand off to another. */
  engine?: string;
}

export interface Provider {
  readonly name: string;
  readonly modes: ReadonlySet<AiMode>;
  readonly vision: boolean;
  run(req: AiRequest, signal: AbortSignal): Promise<ProviderResult>;
  /** Speech to text; absent = voice input not offered. */
  transcribe?(body: TranscribeRequest, signal: AbortSignal): Promise<ProviderResult>;
}

/**
 * Try `primary` first; when it can't take a request (mode, vision, voice) or refuses it before doing
 * billable work, `backup` answers. Errors that may have been billed are never retried elsewhere.
 */
export function withFallback(primary: Provider, backup: Provider): Provider {
  const voice = primary.transcribe ? primary : backup.transcribe ? backup : null;
  const can = (p: Provider, req: AiRequest) =>
    p.modes.has(req.endpoint === "create" ? "create" : req.body.mode) && (req.endpoint !== "vision" || p.vision);
  return {
    name: primary.name,
    modes: new Set([...primary.modes, ...backup.modes]),
    vision: primary.vision || backup.vision,
    async run(req, signal) {
      if (!can(primary, req)) return { ...(await backup.run(req, signal)), engine: backup.name };
      try {
        return { ...(await primary.run(req, signal)), engine: primary.name };
      } catch (err) {
        if (!(err instanceof ProviderNotCharged) || !can(backup, req) || signal.aborted) throw err;
        return { ...(await backup.run(req, signal)), engine: backup.name };
      }
    },
    ...(voice ? { transcribe: async (body: TranscribeRequest, signal: AbortSignal) => ({ ...(await voice.transcribe!(body, signal)), engine: voice.name }) } : {}),
  };
}

/** Thrown by a provider when it failed before doing billable work, so the reservation can be released. */
export class ProviderNotCharged extends Error {}

/** Thrown by a provider that did billable work but produced nothing usable; settles at the measured cost. */
export class ProviderFailed extends Error {
  constructor(readonly creditsUsed: number | null, message = "provider output unusable") {
    super(message);
  }
}

/** Reservation per request; settled to the measured cost when the provider reports one. */
export const ESTIMATED_CREDITS: Record<AiRequest["endpoint"] | "transcribe", number> = { chat: 4, vision: 4, create: 8, transcribe: 2 };

export const PROVIDER_TIMEOUT_MS = 45_000;

export interface LedgerClient {
  reserve(id: string, buckets: Bucket[], amount: number): Promise<ReserveResult> | ReserveResult;
  settle(id: string, actual: number | null): Promise<void> | void;
  release(id: string): Promise<void> | void;
}

function keepValid<T>(items: unknown[] | undefined, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, max: number): T[] {
  const out: T[] = [];
  for (const item of items ?? []) {
    const r = schema.safeParse(item);
    if (r.success) out.push(r.data);
    if (out.length >= max) break;
  }
  return out;
}

/** reserve -> call -> settle/release, with stable error mapping. */
async function metered(
  ledger: LedgerClient,
  buckets: Bucket[],
  requestId: string,
  estimate: number,
  clientSignal: AbortSignal,
  call: (signal: AbortSignal) => Promise<ProviderResult>,
): Promise<ProviderResult> {
  const reservationId = `${buckets[0]!.key}:${requestId}`;
  const reserved = await ledger.reserve(reservationId, buckets, estimate);
  if (!reserved.ok) {
    if (reserved.reason === "duplicate") throw new HttpError("invalid_input", "Request ID already used.");
    throw new HttpError("quota_exceeded", reserved.reason === "global_cap" ? "Beyond's AI is at capacity today. Try again tomorrow." : "You've used today's AI credits.");
  }

  const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]);
  let result: ProviderResult;
  try {
    result = await call(signal);
  } catch (err) {
    if (err instanceof ProviderNotCharged) {
      await ledger.release(reservationId);
      throw new HttpError("provider_unavailable", "The AI service is unavailable right now.");
    }
    // Measured cost if the provider knows it; otherwise it may have been billed: keep the reservation.
    await ledger.settle(reservationId, err instanceof ProviderFailed ? err.creditsUsed : null);
    if (clientSignal.aborted) throw new HttpError("cancelled", "Request cancelled.");
    if (signal.aborted) throw new HttpError("timeout", "The AI took too long to answer.");
    throw new HttpError("provider_unavailable", "The AI service is unavailable right now.");
  }
  await ledger.settle(reservationId, result.creditsUsed);
  return result;
}

/** reserve -> call -> settle/release. Returns a validated response. */
export async function runAi(
  req: AiRequest,
  provider: Provider,
  ledger: LedgerClient,
  buckets: Bucket[],
  clientSignal: AbortSignal,
): Promise<AiResponse> {
  const { requestId } = req.body;
  const mode: AiMode = req.endpoint === "create" ? "create" : req.body.mode;
  if (!provider.modes.has(mode)) throw new HttpError("unsupported_device", `Mode "${mode}" is not available.`);
  if (req.endpoint === "vision" && !provider.vision) throw new HttpError("unsupported_device", "Image understanding is not available.");

  const result = await metered(ledger, buckets, requestId, ESTIMATED_CREDITS[req.endpoint], clientSignal, (signal) => provider.run(req, signal));

  const artifacts = keepValid(result.artifacts, Artifact, 3);
  const actions = keepValid(result.actions, Action, 10);
  const response: AiResponse = {
    requestId,
    schemaVersion: SCHEMA_VERSION,
    text: result.text.slice(0, 20_000),
    engine: result.engine ?? provider.name,
  };
  if (actions.length) response.actions = actions;
  if (artifacts.length) response.artifacts = artifacts;
  return response;
}

/** Voice clip -> text, metered like the other AI calls. */
export async function runTranscribe(
  body: TranscribeRequest,
  provider: Provider,
  ledger: LedgerClient,
  buckets: Bucket[],
  clientSignal: AbortSignal,
): Promise<TranscribeResponse> {
  const transcribe = provider.transcribe?.bind(provider);
  if (!transcribe) throw new HttpError("unsupported_device", "Voice input is not available.");
  const result = await metered(ledger, buckets, body.requestId, ESTIMATED_CREDITS.transcribe, clientSignal, (signal) => transcribe(body, signal));
  return { requestId: body.requestId, schemaVersion: SCHEMA_VERSION, text: result.text.slice(0, 10_000), engine: result.engine ?? provider.name };
}
