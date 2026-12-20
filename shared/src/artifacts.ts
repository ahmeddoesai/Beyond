import { z } from "zod";
import { HexColor, Id, SchemaVersion, text } from "./common.ts";
import { FormulaError, MAX_FORMULA_LENGTH, formulaVariables } from "./formula.ts";

/**
 * AI-generated artifacts are declarative data rendered by trusted client components.
 * No HTML, JS, URLs or code: every field is bounded and typed.
 */

const num = z.number().min(-1e9).max(1e9);
const vec3 = z.tuple([num, num, num]);

const base = { version: SchemaVersion, id: Id, title: text(120) };

export const DiagramData = z
  .strictObject({
    layout: z.enum(["flow", "tree", "mindmap", "radial"]),
    nodes: z.array(z.strictObject({ id: Id, label: text(80), color: HexColor.optional() })).min(1).max(100),
    edges: z.array(z.strictObject({ from: Id, to: Id, label: text(40).optional() })).max(200),
  })
  .check((ctx) => {
    const ids = new Set<string>();
    for (const n of ctx.value.nodes) {
      if (ids.has(n.id)) ctx.issues.push({ code: "custom", message: `duplicate node ${n.id}`, input: n.id });
      ids.add(n.id);
    }
    for (const e of ctx.value.edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) ctx.issues.push({ code: "custom", message: `edge ${e.from}->${e.to} references unknown node`, input: e });
    }
  });

export const ChartData = z
  .strictObject({
    chartType: z.enum(["bar", "line", "pie", "scatter"]),
    labels: z.array(text(40)).min(1).max(50),
    series: z.array(z.strictObject({ name: text(40), values: z.array(num).max(50) })).min(1).max(8),
    xLabel: text(40).optional(),
    yLabel: text(40).optional(),
  })
  .check((ctx) => {
    for (const s of ctx.value.series) {
      if (s.values.length !== ctx.value.labels.length) ctx.issues.push({ code: "custom", message: `series ${s.name} length must match labels`, input: s });
    }
  });

export const SceneData = z.strictObject({
  primitives: z
    .array(
      z.strictObject({
        id: Id,
        shape: z.enum(["box", "sphere", "cylinder", "cone", "torus", "plane"]),
        position: vec3,
        rotation: vec3.optional(),
        scale: z.tuple([z.number().min(0.001).max(1000), z.number().min(0.001).max(1000), z.number().min(0.001).max(1000)]).optional(),
        color: HexColor,
        label: text(60).optional(),
      }),
    )
    .min(1)
    .max(200),
  /** Optional slow spin, radians per second. */
  autoRotate: z.number().min(0).max(2).optional(),
});

/** Built-in simulations with bounded parameters; the client owns the physics code. */
export const SimulationData = z.discriminatedUnion("model", [
  z.strictObject({ model: z.literal("projectile"), params: z.strictObject({ speed: z.number().min(0).max(1000), angleDeg: z.number().min(0).max(90), gravity: z.number().min(0.1).max(100) }) }),
  z.strictObject({ model: z.literal("pendulum"), params: z.strictObject({ length: z.number().min(0.1).max(100), angleDeg: z.number().min(-179).max(179), gravity: z.number().min(0.1).max(100), damping: z.number().min(0).max(1) }) }),
  z.strictObject({ model: z.literal("spring"), params: z.strictObject({ mass: z.number().min(0.01).max(1000), stiffness: z.number().min(0.01).max(10_000), damping: z.number().min(0).max(100), displacement: z.number().min(-100).max(100) }) }),
  z.strictObject({ model: z.literal("orbit"), params: z.strictObject({ centralMass: z.number().min(1).max(1e6), radius: z.number().min(1).max(1e4), speed: z.number().min(0).max(1e4) }) }),
]);

const Formula = z.string().min(1).max(MAX_FORMULA_LENGTH);

/** A small calculator-style app: inputs plus outputs computed by safe formulas (see formula.ts). */
export const MiniAppData = z
  .strictObject({
    controls: z
      .array(
        z.discriminatedUnion("type", [
          z.strictObject({ id: Id, type: z.literal("number"), label: text(60), min: num, max: num, step: z.number().positive().max(1e6), default: num, unit: text(16).optional() }),
          z.strictObject({ id: Id, type: z.literal("slider"), label: text(60), min: num, max: num, step: z.number().positive().max(1e6), default: num, unit: text(16).optional() }),
          z.strictObject({ id: Id, type: z.literal("toggle"), label: text(60), default: z.boolean() }),
        ]),
      )
      .min(1)
      .max(20),
    outputs: z.array(z.strictObject({ id: Id, label: text(60), formula: Formula, unit: text(16).optional(), decimals: z.int().min(0).max(10).optional() })).min(1).max(10),
  })
  .check((ctx) => {
    const ids = new Set<string>();
    for (const c of ctx.value.controls) {
      if (ids.has(c.id)) ctx.issues.push({ code: "custom", message: `duplicate control ${c.id}`, input: c.id });
      ids.add(c.id);
      if ("min" in c && (c.min > c.max || c.default < c.min || c.default > c.max)) ctx.issues.push({ code: "custom", message: `control ${c.id} has bad range`, input: c });
    }
    for (const o of ctx.value.outputs) {
      try {
        for (const v of formulaVariables(o.formula)) {
          if (!ids.has(v)) ctx.issues.push({ code: "custom", message: `output ${o.id} uses unknown control ${v}`, input: o.formula });
        }
      } catch (err) {
        if (!(err instanceof FormulaError)) throw err;
        ctx.issues.push({ code: "custom", message: `output ${o.id}: ${err.message}`, input: o.formula });
      }
    }
  });

export const Artifact = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("diagram"), data: DiagramData }),
  z.strictObject({ ...base, kind: z.literal("chart"), data: ChartData }),
  z.strictObject({ ...base, kind: z.literal("scene"), data: SceneData }),
  z.strictObject({ ...base, kind: z.literal("simulation"), data: SimulationData }),
  z.strictObject({ ...base, kind: z.literal("mini_app"), data: MiniAppData }),
]);
export type Artifact = z.infer<typeof Artifact>;
export const ArtifactKind = z.enum(["diagram", "chart", "scene", "simulation", "mini_app"]);
export type ArtifactKind = z.infer<typeof ArtifactKind>;
