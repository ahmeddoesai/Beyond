import { AiResponse, ApiError, UsageResponse } from "@beyond/shared";
import { describe, expect, it } from "vitest";
import { ESTIMATED_CREDITS, ProviderNotCharged, withFallback, type AiRequest, type Provider, type ProviderResult } from "../src/ai.ts";
import { handleRequest } from "../src/index.ts";
import { makeEnv } from "./helpers.ts";

// Test-only fake provider. Never used outside tests.
function fakeProvider(run: () => Promise<ProviderResult>): Provider {
  return { name: "test-fake", modes: new Set(["fast", "auto", "vision", "create"]), vision: true, run };
}

const chat = (requestId = "req_12345678") => ({ requestId, schemaVersion: 1, locale: "en", mode: "fast", messages: [{ role: "user", content: "hi" }] });

function post(path: string, body: unknown, cookie?: string, signal?: AbortSignal) {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" };
  if (cookie) headers["cookie"] = cookie;
  return new Request(`https://app.test/api/v1${path}`, { method: "POST", headers, body: JSON.stringify(body), signal: signal ?? null });
}

const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0]!;

describe("AI flow", () => {
  it("returns validated output, drops invalid artifacts/actions, charges credits and issues a guest cookie", async () => {
    const env = makeEnv();
    const provider = fakeProvider(async () => ({
      text: "Here you go",
      artifacts: [{ kind: "html", html: "<script>alert(1)</script>" }, { version: 1, id: "c", title: "Chart", kind: "chart", data: { chartType: "bar", labels: ["a"], series: [{ name: "s", values: [1] }] } }],
      actions: [{ id: "x", type: "run_shell", confirmationRequired: false, payload: {} }, { id: "y", type: "open_app", confirmationRequired: false, payload: { appId: "notes" } }],
      creditsUsed: 1,
    }));
    const res = await handleRequest(post("/ai/chat", chat()), env, provider, () => env.ledger);
    expect(res.status).toBe(200);
    const body = AiResponse.parse(await res.json());
    expect(body.engine).toBe("test-fake");
    expect(body.artifacts).toHaveLength(1);
    expect(body.actions?.map((a) => a.type)).toEqual(["open_app"]);
    const cookie = cookieOf(res);
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; Secure; SameSite=Strict/);

    const usage = UsageResponse.parse(await (await handleRequest(new Request("https://app.test/api/v1/usage", { headers: { cookie, "cf-connecting-ip": "203.0.113.9" } }), env, provider, () => env.ledger)).json());
    expect(usage.used).toBe(1);
  });

  it("stops at the guest quota and ignores forged cookies", async () => {
    const env = makeEnv({ guestCredits: 2 * ESTIMATED_CREDITS.chat });
    const provider = fakeProvider(async () => ({ text: "ok", creditsUsed: null }));
    const first = await handleRequest(post("/ai/chat", chat("req_aaaaaaa1")), env, provider, () => env.ledger);
    const cookie = cookieOf(first);
    await handleRequest(post("/ai/chat", chat("req_aaaaaaa2"), cookie), env, provider, () => env.ledger);
    const third = await handleRequest(post("/ai/chat", chat("req_aaaaaaa3"), cookie), env, provider, () => env.ledger);
    expect(third.status).toBe(429);
    expect(ApiError.parse(await third.json()).error.code).toBe("quota_exceeded");

    const forged = cookie.replace(/\.[^.]+$/, ".forged");
    const res = await handleRequest(post("/ai/chat", chat("req_aaaaaaa4"), forged), env, provider, () => env.ledger);
    expect(res.headers.get("set-cookie")).toBeTruthy(); // forged cookie rejected, new session issued
  });

  it("does not repeat inference or charge again for a retried requestId", async () => {
    const env = makeEnv({ guestCredits: 5 * ESTIMATED_CREDITS.chat });
    let calls = 0;
    const provider = fakeProvider(async () => {
      calls++;
      return { text: "ok", creditsUsed: null };
    });
    const first = await handleRequest(post("/ai/chat", chat()), env, provider, () => env.ledger);
    const cookie = cookieOf(first);
    const retry = await handleRequest(post("/ai/chat", chat(), cookie), env, provider, () => env.ledger);
    expect(retry.status).toBe(400);
    expect(calls).toBe(1);
    const usage = UsageResponse.parse(await (await handleRequest(new Request("https://app.test/api/v1/usage", { headers: { cookie } }), env, provider, () => env.ledger)).json());
    expect(usage.used).toBe(ESTIMATED_CREDITS.chat);
  });

  it("releases credits when the provider fails before charging, keeps them when unsure", async () => {
    const env = makeEnv();
    const notCharged = fakeProvider(async () => { throw new ProviderNotCharged(); });
    const r1 = await handleRequest(post("/ai/chat", chat("req_bbbbbbb1")), env, notCharged, () => env.ledger);
    expect(ApiError.parse(await r1.json()).error.code).toBe("provider_unavailable");
    const cookie = cookieOf(r1);
    const unsure = fakeProvider(async () => { throw new Error("network"); });
    await handleRequest(post("/ai/chat", chat("req_bbbbbbb2"), cookie), env, unsure, () => env.ledger);
    const usage = UsageResponse.parse(await (await handleRequest(new Request("https://app.test/api/v1/usage", { headers: { cookie } }), env, unsure, () => env.ledger)).json());
    expect(usage.used).toBe(ESTIMATED_CREDITS.chat);
  });

  it("reports cancellation", async () => {
    const env = makeEnv();
    const ctrl = new AbortController();
    const slow = fakeProvider(() => new Promise((_, reject) => { ctrl.abort(); reject(new Error("aborted")); }));
    const res = await handleRequest(post("/ai/chat", chat(), undefined, ctrl.signal), env, slow, () => env.ledger);
    expect(ApiError.parse(await res.json()).error.code).toBe("cancelled");
  });

  it("rejects modes the provider does not support", async () => {
    const env = makeEnv();
    const p: Provider = { name: "t", modes: new Set(["fast"]), vision: false, run: async () => ({ text: "x", creditsUsed: 0 }) };
    const res = await handleRequest(post("/ai/chat", { ...chat(), mode: "think" }), env, p, () => env.ledger);
    expect(ApiError.parse(await res.json()).error.code).toBe("unsupported_device");
  });
});

describe("withFallback", () => {
  const req = { endpoint: "chat", body: chat() } as AiRequest;
  const signal = new AbortController().signal;
  const named = (name: string, run: () => Promise<ProviderResult>): Provider => ({ ...fakeProvider(run), name });

  it("uses the primary and names it", async () => {
    const p = withFallback(named("A", async () => ({ text: "a", creditsUsed: 1 })), named("B", async () => ({ text: "b", creditsUsed: 1 })));
    expect(await p.run(req, signal)).toMatchObject({ text: "a", engine: "A" });
  });

  it("hands off when the primary refuses before doing work", async () => {
    const p = withFallback(named("A", async () => { throw new ProviderNotCharged("403"); }), named("B", async () => ({ text: "b", creditsUsed: 2 })));
    expect(await p.run(req, signal)).toMatchObject({ text: "b", engine: "B", creditsUsed: 2 });
  });

  it("does not retry errors that may have been billed", async () => {
    let backupRan = false;
    const p = withFallback(named("A", async () => { throw new Error("timeout"); }), named("B", async () => { backupRan = true; return { text: "b", creditsUsed: 1 }; }));
    await expect(p.run(req, signal)).rejects.toThrow("timeout");
    expect(backupRan).toBe(false);
  });

  it("sends voice to whichever provider has it", async () => {
    const backup = { ...named("B", async () => ({ text: "", creditsUsed: 0 })), transcribe: async () => ({ text: "hello", creditsUsed: 1 }) };
    const p = withFallback(named("A", async () => ({ text: "a", creditsUsed: 1 })), backup);
    expect(await p.transcribe!({} as never, signal)).toMatchObject({ text: "hello", engine: "B" });
  });
});
