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

  it("treats 4xx as not charged and 5xx as unknown", async () => {
    const status = (s: number) => (async () => new Response("{}", { status: s })) as unknown as typeof fetch;
    await expect(adaptionProvider(cfg, status(401)).run(chatReq, new AbortController().signal)).rejects.toBeInstanceOf(ProviderNotCharged);
    const e = await adaptionProvider(cfg, status(502)).run(chatReq, new AbortController().signal).catch((x) => x);
    expect(e).not.toBeInstanceOf(ProviderNotCharged);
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
