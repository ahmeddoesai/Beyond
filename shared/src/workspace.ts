import { z } from "zod";
import { HexColor, Id } from "./common.ts";

export const CameraMode = z.enum(["off", "private", "on_demand", "live"]);

export const WorkspaceRecord = z.strictObject({
  /** Incremented on every save; sync rejects a PUT whose expectedVersion is stale. */
  version: z.int().min(0),
  windows: z
    .array(
      z.strictObject({
        id: Id,
        appId: Id,
        x: z.number().min(-10_000).max(10_000),
        y: z.number().min(-10_000).max(10_000),
        w: z.number().min(80).max(10_000),
        h: z.number().min(80).max(10_000),
        z: z.int().min(0).max(10_000),
        minimized: z.boolean(),
      }),
    )
    .max(50),
  theme: z.strictObject({ mode: z.enum(["light", "dark", "system"]), accent: HexColor }),
  dock: z.array(Id).max(30),
  camera: CameraMode,
  performance: z.enum(["performance", "balanced", "ultra", "adaptive"]),
  gestures: z.strictObject({
    enabled: z.boolean(),
    dominantHand: z.enum(["left", "right"]),
    /** 0 = least sensitive, 1 = most. */
    sensitivity: z.number().min(0).max(1),
  }),
});
export type WorkspaceRecord = z.infer<typeof WorkspaceRecord>;
