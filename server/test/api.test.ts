import { ApiError, UsageResponse } from "@beyond/shared";
import { describe, expect, it } from "vitest";
import worker, { type Env } from "../src/index.ts";
import { makeEnv as mk } from "./helpers.ts";

const makeEnv = (adminToken?: string): Env => (adminToken === undefined ? mk() : mk({ adminToken }));

const call = (env: Env, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request(`https://app.test/api/v1${path}`, {
      method,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body),
    }) as Request<unknown, IncomingRequestCfProperties>,
    env,
  );

const chat = { requestId: "req_12345678", schemaVersion: 1, locale: "en", mode: "fast", messages: [{ role: "user", content: "hi" }] };

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  const body = ApiError.parse(await res.json());
  expect(body.error.code).toBe(code);
  return body;
}

describe("api", () => {
  it("serves health and usage", async () => {
    const env = makeEnv();
    expect((await call(env, "GET", "/health")).status).toBe(200);
    const usage = UsageResponse.parse(await (await call(env, "GET", "/usage")).json());
    expect(usage.aiEnabled).toBe(false);
  });

  it("reports an unlimited allowance when the caps are set to unlimited", async () => {
    const env = makeEnv();
    env.GUEST_DAILY_CREDITS = "unlimited";
    env.IP_DAILY_CREDITS = "unlimited";
    env.GLOBAL_DAILY_CREDITS = "unlimited";
    const usage = UsageResponse.parse(await (await call(env, "GET", "/usage")).json());
    expect(usage.allowance).toBe(Number.MAX_SAFE_INTEGER);
    expect(usage.remaining).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("rejects malformed and invalid AI requests with stable errors", async () => {
    const env = makeEnv();
    await expectError(await call(env, "POST", "/ai/chat", "{not json"), 400, "invalid_input");
    await expectError(await call(env, "POST", "/ai/chat", { ...chat, extra: 1 }), 400, "invalid_input");
    await expectError(await call(env, "POST", "/ai/chat", chat, { "content-type": "text/plain" }), 400, "invalid_input");
    const big = await call(env, "POST", "/ai/chat", "x".repeat(3 * 1024 * 1024 + 1));
    await expectError(big, 400, "invalid_input");
  });

  it("does not echo user content in validation errors", async () => {
    const body = await expectError(await call(makeEnv(), "POST", "/ai/chat", { ...chat, locale: "<secret-value>" }), 400, "invalid_input");
    expect(body.error.message).not.toContain("secret-value");
  });

  it("reports hosted AI as unavailable instead of faking a reply, keeping the requestId", async () => {
    const body = await expectError(await call(makeEnv(), "POST", "/ai/chat", chat), 503, "provider_unavailable");
    expect(body.requestId).toBe(chat.requestId);
  });

  it("protects the kill switch and applies it", async () => {
    const env = makeEnv("s3cret-token");
    const off = { schemaVersion: 1, disabled: true, reason: "test" };
    await expectError(await call(env, "POST", "/admin/disable-ai", off), 401, "auth_required");
    await expectError(await call(env, "POST", "/admin/disable-ai", off, { authorization: "Bearer wrong" }), 401, "auth_required");
    const ok = await call(env, "POST", "/admin/disable-ai", off, { authorization: "Bearer s3cret-token" });
    expect(ok.status).toBe(200);
    const res = await expectError(await call(env, "POST", "/ai/chat", chat), 503, "provider_unavailable");
    expect(res.error.message).toMatch(/turned off/);
    for (const path of ["/community/creations", "/community/scores"]) {
      const paused = await expectError(await call(env, "POST", path, {}), 503, "provider_unavailable");
      expect(paused.error.message).toMatch(/turned off/);
    }
  });

  it("keeps admin closed when no token is configured", async () => {
    await expectError(await call(makeEnv(), "POST", "/admin/disable-ai", { schemaVersion: 1, disabled: true, reason: "x" }, { authorization: "Bearer " }), 401, "auth_required");
  });

  it("returns not found for unknown routes and requires auth for sync", async () => {
    await expectError(await call(makeEnv(), "GET", "/nope"), 400, "invalid_input");
    await expectError(await call(makeEnv(), "GET", "/workspace"), 401, "auth_required");
  });
});
