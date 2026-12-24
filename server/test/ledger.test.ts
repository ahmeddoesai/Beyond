import { describe, expect, it } from "vitest";
import { sqliteLedger } from "./helpers.ts";

const buckets = (guest = 10, global = 100) => [
  { key: "guest:a", limit: guest },
  { key: "ip:x", limit: 1000 },
  { key: "global", limit: global },
];

describe("ledger", () => {
  it("reserves until the limit and then refuses", () => {
    const l = sqliteLedger();
    expect(l.reserve("r1", buckets(), 6)).toMatchObject({ ok: true, remaining: 4 });
    expect(l.reserve("r2", buckets(), 6)).toMatchObject({ ok: false, reason: "quota_exceeded" });
    expect(l.reserve("r3", buckets(), 4)).toMatchObject({ ok: true, remaining: 0 });
  });

  it("is idempotent per reservation id", () => {
    const l = sqliteLedger();
    expect(l.reserve("same", buckets(), 3).ok).toBe(true);
    expect(l.reserve("same", buckets(), 3)).toMatchObject({ ok: false, reason: "duplicate" });
    expect(l.usage({ key: "guest:a", limit: 10 }).used).toBe(3);
  });

  it("never oversells under concurrent requests", async () => {
    const l = sqliteLedger();
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => Promise.resolve().then(() => l.reserve(`c${i}`, buckets(10), 1))));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(l.usage({ key: "guest:a", limit: 10 }).used).toBe(10);
  });

  it("enforces the global cap across guests", () => {
    const l = sqliteLedger();
    expect(l.reserve("g1", [{ key: "guest:a", limit: 10 }, { key: "global", limit: 5 }], 4).ok).toBe(true);
    expect(l.reserve("g2", [{ key: "guest:b", limit: 10 }, { key: "global", limit: 5 }], 4)).toMatchObject({ ok: false, reason: "global_cap" });
  });

  it("settles with refunds, keeps unknown costs, releases failures, and finishes only once", () => {
    const l = sqliteLedger();
    const g = { key: "guest:a", limit: 10 };
    l.reserve("s1", buckets(), 5);
    l.settle("s1", 2);
    expect(l.usage(g).used).toBe(2);
    l.settle("s1", 0); // second settle is a no-op
    expect(l.usage(g).used).toBe(2);
    l.reserve("s2", buckets(), 3);
    l.settle("s2", null);
    expect(l.usage(g).used).toBe(5);
    l.reserve("s3", buckets(), 4);
    l.release("s3");
    expect(l.usage(g).used).toBe(5);
    l.reserve("s4", buckets(), 1);
    l.settle("s4", 3); // measured cost above the estimate is charged in full
    expect(l.usage(g).used).toBe(8);
    expect(l.usage({ key: "global", limit: 100 }).used).toBe(8);
  });

  it("resets each UTC day", () => {
    let now = new Date("2026-12-21T23:59:00Z");
    const l = sqliteLedger(() => now);
    l.reserve("d1", buckets(), 10);
    expect(l.reserve("d2", buckets(), 1).ok).toBe(false);
    now = new Date("2026-12-22T00:01:00Z");
    expect(l.reserve("d3", buckets(), 1).ok).toBe(true);
  });
});
