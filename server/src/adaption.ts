import type { AiMode } from "@beyond/shared";
import { ProviderNotCharged, type AiRequest, type Provider } from "./ai.ts";
import { NEURONS_PER_CREDIT, workersAiProvider, type Rate } from "./workersai.ts";

/**
 * Adaption Labs provider: OpenAI-compatible chat completions (POST {base}/chat/completions).
 * Only the transport, reasoning effort and prices live here. Prompts, reply validation and the one
 * repair retry are the Workers AI provider's, so voice and actions behave the same on both.
 */

export interface AdaptionConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Model for chat in "fast" mode; unset = use `model`. */
  fastModel?: string;
  /** Model that accepts images; unset = vision not offered. */
  visionModel?: string;
}

/** 900 global credits a day is then at most about $0.45 of Adaption balance. */
const USD_PER_CREDIT = 0.0005;
/** USD per million tokens, from docs.adaptionlabs.ai/inference-stacks/models (2026-12-24). Unlisted models meter at the highest known rate. */
const PRICES: Record<string, { input: number; output: number }> = {
  "deepseek-v4.1-flash-1017": { input: 0.3, output: 1.2 },
};
const perCredit = (usd: number) => (usd / USD_PER_CREDIT) * NEURONS_PER_CREDIT;
const RATES: Record<string, Rate> = Object.fromEntries(
  Object.entries(PRICES).map(([model, p]) => [model, { input: perCredit(p.input), output: perCredit(p.output) }]),
);

/** Output limit including reasoning; the prompt keeps the visible reply far shorter. */
const MAX_TOKENS = 8_000;

function effort(req: AiRequest): "low" | "high" | "max" {
  if (req.endpoint === "create") return "high";
  return req.body.mode === "fast" ? "low" : req.body.mode === "think" ? "max" : "high";
}

export function adaptionProvider(cfg: AdaptionConfig, fetchImpl: typeof fetch = fetch): Provider {
  const modes: AiMode[] = ["fast", "think", "create", "auto"];
  if (cfg.visionModel) modes.push("vision");

  const transport = (reasoning_effort: string) => ({
    async run(model: string, inputs: { messages: unknown; temperature: number }, { signal }: { signal: AbortSignal }): Promise<unknown> {
      // Network errors and aborts propagate: unknown whether billed, so the caller keeps the reservation.
      const res = await fetchImpl(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        // Workers send no User-Agent by default; bot filters in front of the API can reject that.
        headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json", "user-agent": "beyond-api/0.1" },
        body: JSON.stringify({
          model, messages: inputs.messages, temperature: inputs.temperature,
          response_format: { type: "json_object" }, reasoning_effort, max_completion_tokens: MAX_TOKENS,
        }),
        signal,
      });
      if (res.status >= 400 && res.status < 500) {
        // Rejected before generation (auth, quota, bad request): not billed. Body only for auth failures,
        // which carry no user input; other 4xx bodies may echo the prompt.
        const auth = res.status === 401 || res.status === 403;
        console.error(JSON.stringify({ event: "adaption.rejected", status: res.status, server: res.headers.get("server"), ...(auth ? { body: (await res.text()).slice(0, 200) } : {}) }));
        throw new ProviderNotCharged(`adaption ${res.status}`);
      }
      if (!res.ok) throw new Error(`adaption ${res.status}`);
      return res.json();
    },
  }) as unknown as Ai;

  return {
    name: "Adaption",
    modes: new Set(modes),
    vision: Boolean(cfg.visionModel),
    run: (req, signal) => workersAiProvider({
      ai: transport(effort(req)),
      model: cfg.model,
      ...(cfg.fastModel ? { fastModel: cfg.fastModel } : {}),
      ...(cfg.visionModel ? { visionModel: cfg.visionModel } : {}),
      rates: RATES,
    }).run(req, signal),
  };
}
