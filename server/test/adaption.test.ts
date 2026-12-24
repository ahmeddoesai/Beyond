import { describe, expect, it } from "vitest";
import { ProviderNotCharged, type AiRequest } from "../src/ai.ts";
import { adaptionProvider } from "../src/adaption.ts";

const cfg = { apiKey: "test-key-not-real", baseUrl: "https://adaption.test/api/v1/", model: "deepseek-v4.1-flash-1017" };
const chatReq = { endpoint: "chat" as const, body: { requestId: "req_12345678", schemaVersion: 1 as const, locale: "en", mode: "auto" as const, messages: [{ role: "user" as const, content: "hi" }] } };
const signal = () => new AbortController().signal;

/** Answers with each content in turn (the last one repeats) and records the requests. */
function fake(contents: string[], usage: unknown = { prompt_tokens: 4_000, completion_tokens: 1_000 }) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    const content = contents[Math.min(calls.length, contents.length) - 1];
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content } }], usage }), { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

describe("adaption provider", () => {
  it("sends chat completions with Beyond's full prompt and settles from tokens", async () => {
    const { calls, fetchImpl } = fake(['{"text":"Hello","actions":[{"id":"a","type":"open_app","confirmationRequired":false,"payload":{"appId":"notes"}}]}']);
    const r = await adaptionProvider(cfg, fetchImpl).run(chatReq, signal());
    expect(calls[0]!.url).toBe("https://adaption.test/api/v1/chat/completions");
    expect(calls[0]!.headers["authorization"]).toBe("Bearer test-key-not-real");
    expect(calls[0]!.body).toMatchObject({ model: cfg.model, reasoning_effort: "high", response_format: { type: "json_object" } });
    expect(calls[0]!.body.messages[0].content).toContain("Current local date and time");
    expect(calls[0]!.body.messages[1]).toEqual({ role: "user", content: "hi" });
    expect(r).toMatchObject({ text: "Hello", actions: [{ type: "open_app" }] });
    expect(r.creditsUsed).toBe(5); // $0.0012 in + $0.0012 out at $0.0005 a credit = 4.8
  });

  it("reasons hardest in think mode, least in fast mode", async () => {
    const { calls, fetchImpl } = fake(['{"text":"ok"}']);
    const p = adaptionProvider({ ...cfg, fastModel: "quick" }, fetchImpl);
    for (const mode of ["fast", "auto", "think"] as const) await p.run({ ...chatReq, body: { ...chatReq.body, mode } }, signal());
    expect(calls.map((c) => [c.body.model, c.body.reasoning_effort])).toEqual([["quick", "low"], [cfg.model, "high"], [cfg.model, "max"]]);
  });

  it("asks once more when the reply is not valid", async () => {
    const { calls, fetchImpl } = fake(["{broken", '{"text":"fixed"}']);
    expect((await adaptionProvider(cfg, fetchImpl).run(chatReq, signal())).text).toBe("fixed");
    expect(calls).toHaveLength(2);
  });

  it("treats 4xx as not charged and 5xx as unknown", async () => {
    const status = (s: number) => (async () => new Response("{}", { status: s })) as unknown as typeof fetch;
    for (const s of [400, 401, 403, 429]) {
      await expect(adaptionProvider(cfg, status(s)).run(chatReq, signal())).rejects.toBeInstanceOf(ProviderNotCharged);
    }
    const e = await adaptionProvider(cfg, status(502)).run(chatReq, signal()).catch((x) => x);
    expect(e).not.toBeInstanceOf(ProviderNotCharged);
  });

  it("sends images only when a vision model is configured", async () => {
    expect(adaptionProvider(cfg).vision).toBe(false);
    const { calls, fetchImpl } = fake(['{"text":"A mug."}']);
    const p = adaptionProvider({ ...cfg, visionModel: "v" }, fetchImpl);
    expect(p.modes.has("vision")).toBe(true);
    const req = { endpoint: "vision", body: { requestId: "req_12345678", schemaVersion: 1, locale: "en", mode: "vision", question: "What is it?", image: { mimeType: "image/png", dataBase64: "AAAA" } } } as unknown as AiRequest;
    await p.run(req, signal());
    expect(calls[0]!.body.model).toBe("v");
    expect(calls[0]!.body.messages[1].content[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } });
  });
});
