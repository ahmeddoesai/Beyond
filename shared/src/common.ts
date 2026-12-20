import { z } from "zod";

/** Bump when any wire shape changes incompatibly. Both client and server check it. */
export const SCHEMA_VERSION = 1 as const;

export const SchemaVersion = z.literal(SCHEMA_VERSION);

/** Short machine id: app ids, window ids, control ids, node ids. */
export const Id = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/, "invalid id");

export const RequestId = z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/, "invalid requestId");

export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");

/** Plain display text. Renderers must show it as text, never as HTML. */
export const text = (max: number) => z.string().trim().min(1).max(max);

export const Locale = z.string().regex(/^[a-z]{2,3}(-[A-Z][a-zA-Z]{1,3})?$/, "expected BCP 47 tag like en or ar-AE");
