import { describe, expect, it } from "vitest";
import { ProviderNotCharged } from "../src/ai.ts";
import { adaptionProvider, parseModelReply } from "../src/adaption.ts";

const cfg = { apiKey: "test-key-not-real", baseUrl: "https://adaption.test/api/v1/", model: "m1" };
const chatReq = { endpoint: "chat" as const, body: { requestId: "req_12345678", schemaVersion: 1 as const, locale: "en", mode: "fast" as const, messages: [{ role: "user" as const, content: "hi" }] } };

describe("adaption provider", () => {
  it("sends a Responses-style request and parses the JSON envelope", async () => {
    let sent: { url: string; init: RequestInit } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: '{"text":"Hello","actions":[{"id":"a","type":"open_app","confirmationRequired":false,"payload":{"appId":"notes"}}]}' }] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await adaptionProvider(cfg, fetchImpl).run(chatReq, new AbortController().signal);
    expect(sent!.url).toBe("https://adaption.test/api/v1/responses");
    expect((sent!.init.headers as Record<string, string>)["authorization"]).toBe("Bearer test-key-not-real");
    const body = JSON.parse(String(sent!.init.body));
    expect(body.model).toBe("m1");
    expect(body.input[0].content[0]).toEqual({ type: "input_text", text: "hi" });
    expect(r.text).toBe("Hello");
    expect(r.actions).toHaveLength(1);
    expect(r.creditsUsed).toBeNull();
  });

  it("converts the reported usage.cost (USD) into credits when a rate is set", async () => {
    const reply = (usage: unknown) => (async () => new Response(JSON.stringify({ output_text: '{"text":"ok"}', usage }), { status: 200 })) as unknown as typeof fetch;
    const run = (c: typeof cfg & { usdPerCredit?: number }, usage: unknown) => adaptionProvider(c, reply(usage)).run(chatReq, new AbortController().signal);
    expect((await run({ ...cfg, usdPerCredit: 0.001 }, { cost: 0.00305 })).creditsUsed).toBeCloseTo(3.05);
    expect((await run(cfg, { cost: 0.00305 })).creditsUsed).toBeNull();
    expect((await run({ ...cfg, usdPerCredit: 0.001 }, { cost: "0.1" })).creditsUsed).toBeNull();
    expect((await run({ ...cfg, usdPerCredit: 0.001 }, undefined)).creditsUsed).toBeNull();
  });

  it("treats 4xx as not charged and 5xx as unknown", async () => {
    const status = (s: number) => (async () => new Response("{}", { status: s })) as unknown as typeof fetch;
    await expect(adaptionProvider(cfg, status(401)).run(chatReq, new AbortController().signal)).rejects.toBeInstanceOf(ProviderNotCharged);
    const e = await adaptionProvider(cfg, status(502)).run(chatReq, new AbortController().signal).catch((x) => x);
    expect(e).not.toBeInstanceOf(ProviderNotCharged);
  });

  it("uses the fast model only for chat in fast mode", async () => {
    const models: string[] = [];
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      models.push(JSON.parse(String(init.body)).model);
      return new Response(JSON.stringify({ output_text: '{"text":"ok"}' }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = adaptionProvider({ ...cfg, fastModel: "quick" }, fetchImpl);
    const signal = new AbortController().signal;
    await p.run(chatReq, signal);
    await p.run({ ...chatReq, body: { ...chatReq.body, mode: "think" } }, signal);
    await adaptionProvider(cfg, fetchImpl).run(chatReq, signal);
    expect(models).toEqual(["quick", "m1", "m1"]);
  });

  it("only offers vision when a vision model is configured", () => {
    expect(adaptionProvider(cfg).vision).toBe(false);
    expect(adaptionProvider({ ...cfg, visionModel: "v" }).modes.has("vision")).toBe(true);
  });

  it("falls back to plain text when the model ignores the format", () => {
    expect(parseModelReply("just words")).toEqual({ text: "just words" });
    expect(parseModelReply('```json\n{"text":"hi"}\n```')).toEqual({ text: "hi" });
    expect(parseModelReply("{broken")).toEqual({ text: "{broken" });
  });
});
