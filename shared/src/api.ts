import { z } from "zod";
import { Action } from "./actions.ts";
import { Artifact, ArtifactKind } from "./artifacts.ts";
import { Id, Locale, RequestId, SchemaVersion, text } from "./common.ts";
import { WorkspaceRecord } from "./workspace.ts";

/** Request/response bodies for /api/v1. See docs/CONTRACTS.md. */

export const API_PREFIX = "/api/v1" as const;

export const AiMode = z.enum(["fast", "think", "vision", "create", "auto"]);
export type AiMode = z.infer<typeof AiMode>;

/** What the assistant may know about the workspace. Only what the client chooses to share. */
export const WorkspaceContext = z.strictObject({
  openApps: z.array(Id).max(30),
  focusedAppId: Id.optional(),
  /** Open windows, so the assistant can close or move a specific one. */
  windows: z.array(z.strictObject({ id: Id, appId: Id })).max(30).optional(),
  /** The user's IANA time zone (e.g. "Asia/Dubai"); the server uses it to resolve "tomorrow", "in 2 hours". Unknown zones fall back to UTC. */
  timeZone: z.string().regex(/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/, "expected an IANA time zone").optional(),
});
export type WorkspaceContext = z.infer<typeof WorkspaceContext>;

const common = {
  /** Client-generated; the server uses it for idempotency and cancellation. */
  requestId: RequestId,
  schemaVersion: SchemaVersion,
  locale: Locale,
};

// POST /api/v1/ai/chat
export const ChatRequest = z.strictObject({
  ...common,
  mode: AiMode,
  messages: z.array(z.strictObject({ role: z.enum(["user", "assistant"]), content: text(4_000) })).min(1).max(30),
  context: WorkspaceContext.optional(),
});
export type ChatRequest = z.infer<typeof ChatRequest>;

export const MAX_IMAGE_SIDE = 2048;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

// POST /api/v1/ai/vision: one image the user deliberately captured or picked.
export const VisionRequest = z.strictObject({
  ...common,
  mode: z.enum(["vision", "think", "create"]),
  question: text(2_000),
  image: z.strictObject({
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    width: z.int().min(16).max(MAX_IMAGE_SIDE),
    height: z.int().min(16).max(MAX_IMAGE_SIDE),
    // base64 is 4/3 of the byte size
    dataBase64: z.string().max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3)).regex(/^[A-Za-z0-9+/]+={0,2}$/, "invalid base64"),
  }),
  context: WorkspaceContext.optional(),
});
export type VisionRequest = z.infer<typeof VisionRequest>;

// POST /api/v1/ai/create
export const CreateRequest = z.strictObject({
  ...common,
  description: text(2_000),
  kind: ArtifactKind,
  context: z.string().max(4_000).optional(),
});
export type CreateRequest = z.infer<typeof CreateRequest>;

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

// POST /api/v1/ai/transcribe: a short voice clip (at most ~60 s) the user deliberately recorded.
export const TranscribeRequest = z.strictObject({
  ...common,
  audio: z.strictObject({
    // Container type only, without codec parameters ("audio/webm", not "audio/webm;codecs=opus").
    mimeType: z.enum(["audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg"]),
    dataBase64: z.string().min(16).max(Math.ceil((MAX_AUDIO_BYTES * 4) / 3)).regex(/^[A-Za-z0-9+/]+={0,2}$/, "invalid base64"),
  }),
});
export type TranscribeRequest = z.infer<typeof TranscribeRequest>;

export const Usage = z.strictObject({
  creditsUsed: z.int().min(0),
  creditsRemaining: z.int().min(0),
});

/** Successful response from every /ai/* endpoint. Invalid actions or artifacts are dropped server-side before this is sent. */
export const AiResponse = z.strictObject({
  requestId: RequestId,
  schemaVersion: SchemaVersion,
  text: z.string().max(20_000),
  actions: z.array(Action).max(10).optional(),
  artifacts: z.array(Artifact).max(3).optional(),
  usage: Usage.optional(),
  /** Which engine answered, shown to the user for honesty, e.g. "browser-local" or a provider name. */
  engine: z.string().min(1).max(60),
});
export type AiResponse = z.infer<typeof AiResponse>;

export const TranscribeResponse = z.strictObject({
  requestId: RequestId,
  schemaVersion: SchemaVersion,
  text: z.string().max(10_000),
  usage: Usage.optional(),
  engine: z.string().min(1).max(60),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponse>;

// GET /api/v1/usage
export const UsageResponse = z.strictObject({
  schemaVersion: SchemaVersion,
  aiEnabled: z.boolean(),
  allowance: z.int().min(0),
  used: z.int().min(0),
  remaining: z.int().min(0),
  resetsAt: z.iso.datetime(),
});
export type UsageResponse = z.infer<typeof UsageResponse>;

// GET /api/v1/workspace -> WorkspaceResponse; PUT body -> WorkspacePut
export const WorkspaceResponse = z.strictObject({ schemaVersion: SchemaVersion, workspace: WorkspaceRecord, updatedAt: z.iso.datetime() });
export const WorkspacePut = z.strictObject({ schemaVersion: SchemaVersion, expectedVersion: z.int().min(0), workspace: WorkspaceRecord });

// POST /api/v1/admin/disable-ai
export const AdminDisableAi = z.strictObject({ schemaVersion: SchemaVersion, disabled: z.boolean(), reason: text(200) });
