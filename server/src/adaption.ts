import { Action, Artifact, type AiMode } from "@beyond/shared";
import { z } from "zod";
import { ProviderNotCharged, type AiRequest, type Provider, type ProviderResult } from "./ai.ts";

/**
 * Adaption Labs provider: OpenAI Responses-style API (POST {base}/responses).
 * Verified live 2026-12-20: this request shape returns 200 with model output; a bad key returns 403
 * with an OpenAI-style {error:{message,type}} body. gemma-4-31b-it read a test image correctly (vision).
 */

export interface AdaptionConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Model for chat in "fast" mode; unset = use `model`. */
  fastModel?: string;
  /** Model that accepts images; unset = vision not offered. */
  visionModel?: string;
  /** Converts the provider's reported usage.cost (USD) into Beyond credits; unset = keep estimates. */
  usdPerCredit?: number;
}

const MAX_OUTPUT_TOKENS = 2_000;

// Generated once from the shared schemas so the prompt always matches what the server accepts.
const ARTIFACT_SCHEMA = JSON.stringify(z.toJSONSchema(Artifact, { io: "input", unrepresentable: "any" }));
const ACTION_SCHEMA = JSON.stringify(z.toJSONSchema(Action, { io: "input", unrepresentable: "any" }));

function instructions(req: AiRequest): string {
  const locale = req.body.locale;
  const base = [
    "You are the assistant inside Beyond, a spatial workspace in the browser.",
    "You can only affect the workspace through the listed actions; you cannot control the user's computer, browse, or run code.",
    `Reply in the user's language (locale ${locale}). Be concise.`,
    'Respond with ONE JSON object only, no markdown: {"text": string, "actions"?: Action[], "artifacts"?: Artifact[]}.',
    `Action JSON schema: ${ACTION_SCHEMA}`,
  ];
  if (req.endpoint === "create" || req.endpoint === "vision" || req.body.mode === "create" || req.body.mode === "auto") {
    base.push(`When a visual helps, include at most one artifact. Artifact JSON schema: ${ARTIFACT_SCHEMA}`);
  }
  if (req.endpoint === "create") base.push(`The user wants an artifact of kind "${req.body.kind}". Always include exactly one.`);
  if (req.endpoint !== "create" && req.body.context) base.push(`Open apps: ${req.body.context.openApps.join(", ") || "none"}.`);
  return base.join("\n");
}

type InputItem = { role: "user" | "assistant"; content: ({ type: "input_text"; text: string } | { type: "output_text"; text: string } | { type: "input_image"; image_url: string })[] };

function input(req: AiRequest): InputItem[] {
  switch (req.endpoint) {
    case "chat":
      return req.body.messages.map((m) =>
        m.role === "user" ? { role: "user", content: [{ type: "input_text", text: m.content }] } : { role: "assistant", content: [{ type: "output_text", text: m.content }] },
      );
    case "vision":
      return [{ role: "user", content: [
        { type: "input_text", text: req.body.question },
        { type: "input_image", image_url: `data:${req.body.image.mimeType};base64,${req.body.image.dataBase64}` },
      ] }];
    case "create":
      return [{ role: "user", content: [{ type: "input_text", text: req.body.context ? `${req.body.description}\n\nContext:\n${req.body.context}` : req.body.description }] }];
  }
}

/** Pulls the output text out of a Responses-style body. */
export function outputText(body: unknown): string {
  const b = body as { output_text?: unknown; output?: { content?: { type?: string; text?: unknown }[] }[] };
  if (typeof b?.output_text === "string") return b.output_text;
  const parts: string[] = [];
  for (const item of b?.output ?? []) for (const c of item.content ?? []) if (typeof c.text === "string") parts.push(c.text);
  return parts.join("");
}

/** Parses the model's JSON envelope; falls back to plain text when the model ignored the format. */
export function parseModelReply(raw: string): Omit<ProviderResult, "creditsUsed"> {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const obj = JSON.parse(raw.slice(start, end + 1)) as { text?: unknown; actions?: unknown; artifacts?: unknown };
      if (typeof obj.text === "string") {
        const out: Omit<ProviderResult, "creditsUsed"> = { text: obj.text };
        if (Array.isArray(obj.actions)) out.actions = obj.actions;
        if (Array.isArray(obj.artifacts)) out.artifacts = obj.artifacts;
        return out;
      }
    } catch {
      // fall through to plain text
    }
  }
  return { text: raw.trim() };
}

export function adaptionProvider(cfg: AdaptionConfig, fetchImpl: typeof fetch = fetch): Provider {
  const modes: AiMode[] = ["fast", "think", "create", "auto"];
  if (cfg.visionModel) modes.push("vision");
  return {
    // Not the model id: chat and vision use different models.
    name: "Adaption",
    modes: new Set(modes),
    vision: Boolean(cfg.visionModel),
    async run(req, signal) {
      const model = req.endpoint === "vision" ? cfg.visionModel!
        : req.endpoint === "chat" && req.body.mode === "fast" && cfg.fastModel ? cfg.fastModel
        : cfg.model;
      // Network errors and aborts propagate: unknown whether billed, so the caller keeps the reservation.
      const res = await fetchImpl(`${cfg.baseUrl.replace(/\/$/, "")}/responses`, {
        method: "POST",
        // Workers send no User-Agent by default; bot filters in front of the API can reject that.
        headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json", "user-agent": "beyond-api/0.1" },
        body: JSON.stringify({ model, instructions: instructions(req), input: input(req), max_output_tokens: MAX_OUTPUT_TOKENS }),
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
      const body: unknown = await res.json();
      const usage = (body as { usage?: { cost?: unknown; input_tokens?: unknown; output_tokens?: unknown } }).usage;
      const cost = typeof usage?.cost === "number" && usage.cost >= 0 ? usage.cost : null;
      // Metadata only, never content.
      console.log(JSON.stringify({ event: "adaption.usage", model, cost, input: usage?.input_tokens, output: usage?.output_tokens }));
      return { ...parseModelReply(outputText(body)), creditsUsed: cost !== null && cfg.usdPerCredit ? cost / cfg.usdPerCredit : null };
    },
  };
}
