import {
  API_PREFIX, AdminDisableAi, ChatRequest, CreateRequest, SCHEMA_VERSION, VisionRequest, type UsageResponse,
} from "@beyond/shared";
import { HttpError, apiError, json, readBody, safeEqual } from "./http.ts";

export interface Env {
  /** Runtime switches. Key "ai_disabled" = "1" turns all AI endpoints off. */
  CONTROL: KVNamespace;
  /** Secret. If unset, admin endpoints are closed. */
  ADMIN_TOKEN?: string;
}

const AI_DISABLED_KEY = "ai_disabled";

async function aiDisabled(env: Env): Promise<boolean> {
  return (await env.CONTROL.get(AI_DISABLED_KEY)) === "1";
}

function requireAdmin(req: Request, env: Env): void {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!env.ADMIN_TOKEN || !token || !safeEqual(token, env.ADMIN_TOKEN)) {
    throw new HttpError("auth_required", "Admin authorization required.");
  }
}

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : null;
  if (path === null) return apiError("invalid_input", "Not found.");
  const route = `${req.method} ${path}`;

  switch (route) {
    case "GET /health":
      return json({ schemaVersion: SCHEMA_VERSION, ok: true });

    case "POST /ai/chat":
    case "POST /ai/vision":
    case "POST /ai/create": {
      const schema = path === "/ai/chat" ? ChatRequest : path === "/ai/vision" ? VisionRequest : CreateRequest;
      const body = await readBody(req, schema);
      if (await aiDisabled(env)) return apiError("provider_unavailable", "AI is temporarily turned off.", body.requestId);
      // No hosted engine is connected yet (see docs/DECISIONS.md). Say so honestly instead of faking a reply.
      return apiError("provider_unavailable", "Hosted AI is not available. Use the on-device assistant.", body.requestId);
    }

    case "GET /usage": {
      const body: UsageResponse = {
        schemaVersion: SCHEMA_VERSION,
        aiEnabled: false,
        allowance: 0,
        used: 0,
        remaining: 0,
        resetsAt: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1)).toISOString(),
      };
      return json(body);
    }

    case "GET /workspace":
    case "PUT /workspace":
      return apiError("auth_required", "Cloud sync needs an account, which is not available yet.");

    case "POST /admin/disable-ai": {
      requireAdmin(req, env);
      const body = await readBody(req, AdminDisableAi);
      if (body.disabled) await env.CONTROL.put(AI_DISABLED_KEY, "1");
      else await env.CONTROL.delete(AI_DISABLED_KEY);
      // Audit metadata only, no content.
      console.log(JSON.stringify({ event: "admin.disable_ai", disabled: body.disabled, reason: body.reason, at: new Date().toISOString() }));
      return json({ schemaVersion: SCHEMA_VERSION, aiDisabled: body.disabled });
    }

    default:
      return apiError("invalid_input", "Not found.");
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handle(req, env);
    } catch (err) {
      if (err instanceof HttpError) return apiError(err.code, err.message);
      console.error(JSON.stringify({ event: "unhandled", name: (err as Error)?.name }));
      return apiError("provider_unavailable", "Something went wrong. Please try again.");
    }
  },
} satisfies ExportedHandler<Env>;
