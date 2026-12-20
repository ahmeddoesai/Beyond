import type { Artifact } from "@beyond/shared";

/**
 * Fail-closed text moderation for public community content: a small local pre-check,
 * then Llama Guard on Workers AI. Anything but a clear "safe" verdict is not published.
 */

const MODEL = "@cf/meta/llama-guard-3-8b";
/** Longer texts are refused rather than partly checked. */
export const MAX_MODERATED_CHARS = 8_000;

// shortcut: tiny list of obvious English slurs plus links (spam); Llama Guard does the real work. Grow it from real reports.
const BLOCKED = /\b(?:nigg(?:a|er)s?|fag(?:got)?s?|retards?|kikes?|spics?|trann(?:y|ies)|porn|nudes?|hentai|cunts?)\b|https?:|www\.|\.(?:com|net|org|ru|xyz|io)\b/;
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", $: "s" };

export function locallyBlocked(text: string): boolean {
  const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return BLOCKED.test(plain) || BLOCKED.test(plain.replace(/[013457@$]/g, (c) => LEET[c] ?? c));
}

/** Every string inside an artifact (titles, labels, units, ids), deduplicated, one per line. */
export function artifactText(artifact: Artifact): string {
  const seen = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === "string") seen.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(artifact);
  return [...seen].join("\n");
}

// Safe verdicts only, so repeated nicknames don't cost a model call per score.
const safeCache = new Set<string>();

export type Verdict = "safe" | "unsafe" | "error";

export async function moderate(ai: Ai, text: string): Promise<Verdict> {
  if (text.length > MAX_MODERATED_CHARS || locallyBlocked(text)) return "unsafe";
  if (safeCache.has(text)) return "safe";
  try {
    const out = await ai.run(MODEL, { messages: [{ role: "user", content: text }] });
    const r = out.response;
    const safe = typeof r === "string" ? /^\s*safe\b/i.test(r) : r?.safe === true;
    const unsafe = typeof r === "string" ? /^\s*unsafe\b/i.test(r) : r?.safe === false;
    if (safe) {
      if (safeCache.size >= 1_000) safeCache.clear();
      safeCache.add(text);
    }
    return safe ? "safe" : unsafe ? "unsafe" : "error";
  } catch {
    return "error";
  }
}
