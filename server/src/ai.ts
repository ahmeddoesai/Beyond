import {
  Action, Artifact, SCHEMA_VERSION,
  type AiMode, type AiResponse, type ChatRequest, type CreateRequest, type VisionRequest,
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
}

export interface Provider {
  readonly name: string;
  readonly modes: ReadonlySet<AiMode>;
  readonly vision: boolean;
  run(req: AiRequest, signal: AbortSignal): Promise<ProviderResult>;
}

/** Thrown by a provider when it failed before doing billable work, so the reservation can be released. */
export class ProviderNotCharged extends Error {}

/** Reservation per request; settled to the measured cost when the provider reports one. Live chat cost ~3 credits (qwen3.5 reasons). */
export const ESTIMATED_CREDITS: Record<AiRequest["endpoint"], number> = { chat: 4, vision: 4, create: 5 };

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

  const reservationId = `${buckets[0]!.key}:${requestId}`;
  const reserved = await ledger.reserve(reservationId, buckets, ESTIMATED_CREDITS[req.endpoint]);
  if (!reserved.ok) {
    throw new HttpError("quota_exceeded", reserved.reason === "global_cap" ? "Beyond's AI is at capacity today. Try again tomorrow." : "You've used today's AI credits.");
  }

  const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]);
  let result: ProviderResult;
  try {
    result = await provider.run(req, signal);
  } catch (err) {
    if (err instanceof ProviderNotCharged) {
      await ledger.release(reservationId);
      throw new HttpError("provider_unavailable", "The AI service is unavailable right now.");
    }
    await ledger.settle(reservationId, null); // may have been billed: keep the reservation
    if (clientSignal.aborted) throw new HttpError("cancelled", "Request cancelled.");
    if (signal.aborted) throw new HttpError("timeout", "The AI took too long to answer.");
    throw new HttpError("provider_unavailable", "The AI service is unavailable right now.");
  }
  await ledger.settle(reservationId, result.creditsUsed);

  const artifacts = keepValid(result.artifacts, Artifact, 3);
  const actions = keepValid(result.actions, Action, 10);
  const response: AiResponse = {
    requestId,
    schemaVersion: SCHEMA_VERSION,
    text: result.text.slice(0, 20_000),
    engine: provider.name,
  };
  if (actions.length) response.actions = actions;
  if (artifacts.length) response.artifacts = artifacts;
  return response;
}
