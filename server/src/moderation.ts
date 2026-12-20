import type { Env } from "./index.ts";
import { DEFAULT_GUARD_MODEL, replyText } from "./workersai.ts";

export interface ModerationResult {
  safe: boolean;
  /** Llama Guard hazard codes ("S1".."S14"), or "unavailable" / "too_long" when we could not check. */
  categories: string[];
}

const MAX_CHARS = 8_000;

/**
 * Classifies user-published text with Llama Guard. Fail-closed: no binding, a model error,
 * an unreadable verdict or text too long to check all count as not safe.
 * Costs neurons (~44k per million input tokens) outside the credit ledger: callers should meter it.
 */
export async function moderate(env: Pick<Env, "AI" | "AI_MODEL_GUARD">, text: string): Promise<ModerationResult> {
  if (!env.AI) return { safe: false, categories: ["unavailable"] };
  if (text.length > MAX_CHARS) return { safe: false, categories: ["too_long"] };
  let out: unknown;
  try {
    out = await env.AI.run(env.AI_MODEL_GUARD || DEFAULT_GUARD_MODEL, { messages: [{ role: "user", content: text }], max_tokens: 32, temperature: 0 });
  } catch {
    console.error(JSON.stringify({ event: "moderation.error" }));
    return { safe: false, categories: ["unavailable"] };
  }
  const response = (out as { response?: unknown } | null)?.response;
  if (response && typeof response === "object") {
    const r = response as { safe?: unknown; categories?: unknown };
    if (typeof r.safe === "boolean") {
      const categories = Array.isArray(r.categories) ? r.categories.filter((c): c is string => typeof c === "string").slice(0, 14) : [];
      return { safe: r.safe, categories };
    }
  }
  const verdict = replyText(out).trim();
  if (/^safe\b/i.test(verdict)) return { safe: true, categories: [] };
  if (/^unsafe\b/i.test(verdict)) return { safe: false, categories: verdict.match(/\bS\d{1,2}\b/g) ?? [] };
  return { safe: false, categories: ["unavailable"] };
}
