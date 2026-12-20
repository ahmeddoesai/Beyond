import { z } from "zod";
import { HexColor, Id, text } from "./common.ts";

const coord = z.number().min(-10_000).max(10_000);
const size = z.number().min(80).max(10_000);

const base = { id: Id, confirmationRequired: z.boolean() };

/**
 * Workspace actions the assistant may propose. This is the whole allowlist:
 * anything else fails validation. The client dispatcher still checks the user's
 * mode (Manual/Assisted/Autonomous) and permissions; it never trusts the model's
 * `confirmationRequired` to be true when it should be (see requiresConfirmation).
 */
export const Action = z.discriminatedUnion("type", [
  z.strictObject({ ...base, type: z.literal("open_app"), payload: z.strictObject({ appId: Id }) }),
  z.strictObject({ ...base, type: z.literal("close_window"), payload: z.strictObject({ windowId: Id }) }),
  z.strictObject({
    ...base,
    type: z.literal("move_window"),
    payload: z.strictObject({ windowId: Id, x: coord, y: coord, w: size.optional(), h: size.optional() }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("set_theme"),
    payload: z.strictObject({ mode: z.enum(["light", "dark", "system"]).optional(), accent: HexColor.optional() }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("create_note"),
    payload: z.strictObject({ title: text(120), body: z.string().max(10_000) }),
  }),
  z.strictObject({ ...base, type: z.literal("save_artifact"), payload: z.strictObject({ artifactId: Id }) }),
  /** Open an artifact from the same response in its own window. */
  z.strictObject({ ...base, type: z.literal("show_artifact"), payload: z.strictObject({ artifactId: Id }) }),
  z.strictObject({ ...base, type: z.literal("arrange_windows"), payload: z.strictObject({ layout: z.enum(["grid", "cascade", "focus"]) }) }),
  z.strictObject({
    ...base,
    type: z.literal("add_reminder"),
    payload: z.strictObject({ title: text(120), due: z.iso.datetime({ local: true }).optional(), note: z.string().max(1_000).optional() }),
  }),
  z.strictObject({
    ...base,
    type: z.literal("add_event"),
    payload: z.strictObject({
      title: text(120),
      date: z.iso.date(),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM").optional(),
      durationMin: z.int().min(5).max(24 * 60).optional(),
    }),
  }),
  z.strictObject({ ...base, type: z.literal("set_timer"), payload: z.strictObject({ minutes: z.number().min(0.1).max(600), label: text(60).optional() }) }),
  z.strictObject({ ...base, type: z.literal("start_game"), payload: z.strictObject({ game: z.enum(["pong", "basketball", "bubbles", "hockey"]) }) }),
  z.strictObject({
    ...base,
    type: z.literal("set_environment"),
    payload: z.strictObject({ scene: z.enum(["ember", "ocean", "dune"]).optional(), immersion: z.number().min(0).max(1).optional() }),
  }),
  z.strictObject({ ...base, type: z.literal("set_dock"), payload: z.strictObject({ position: z.enum(["left", "right", "top", "bottom"]) }) }),
]);
export type Action = z.infer<typeof Action>;
export type ActionType = Action["type"];

/** Actions that change or store user data always ask, whatever the model said. */
export const SENSITIVE_ACTION_TYPES: ReadonlySet<ActionType> = new Set(["close_window", "create_note", "save_artifact", "add_reminder", "add_event"]);

export function requiresConfirmation(action: Action): boolean {
  return action.confirmationRequired || SENSITIVE_ACTION_TYPES.has(action.type);
}
