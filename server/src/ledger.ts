/**
 * Server-authoritative credit ledger. Runs inside one Durable Object, so calls are
 * serialized; each method runs in a single storage transaction with no awaits.
 *
 * Flow per AI request: reserve (estimate) -> provider call -> settle (actual) or release (failed before charge).
 * If the actual cost is unknown, settle keeps the full reservation (conservative); a known cost
 * above the estimate is charged in full so the global cap tracks real spend.
 * Every reservation checks three buckets at once: the guest/user, their IP, and a global cap.
 */

export interface Sql {
  exec(query: string, ...bindings: (string | number | null)[]): { toArray(): Record<string, unknown>[] };
}

export interface Bucket {
  key: string;
  limit: number;
}

export type ReserveResult =
  | { ok: true; reserved: number; remaining: number }
  | { ok: false; reason: "quota_exceeded" | "global_cap"; remaining: number };

export function periodOf(now: Date): string {
  return now.toISOString().slice(0, 10); // daily, UTC
}

export class Ledger {
  constructor(
    private readonly sql: Sql,
    private readonly transaction: <T>(fn: () => T) => T,
    private readonly now: () => Date = () => new Date(),
  ) {
    sql.exec(`CREATE TABLE IF NOT EXISTS usage (bucket TEXT NOT NULL, period TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (bucket, period))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY, buckets TEXT NOT NULL, period TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL)`);
  }

  private used(bucket: string, period: string): number {
    const row = this.sql.exec(`SELECT used FROM usage WHERE bucket = ? AND period = ?`, bucket, period).toArray()[0];
    return Number(row?.["used"] ?? 0);
  }

  private add(bucket: string, period: string, delta: number): void {
    this.sql.exec(
      `INSERT INTO usage (bucket, period, used) VALUES (?, ?, ?) ON CONFLICT (bucket, period) DO UPDATE SET used = MAX(0, used + excluded.used)`,
      bucket, period, delta,
    );
  }

  /** Idempotent per id: repeating a reserve returns the original outcome without charging twice. */
  reserve(id: string, buckets: Bucket[], amount: number): ReserveResult {
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("amount must be a positive integer");
    return this.transaction(() => {
      const period = periodOf(this.now());
      const primary = buckets[0]!;
      const existing = this.sql.exec(`SELECT amount, status FROM reservations WHERE id = ?`, id).toArray()[0];
      if (existing) {
        return { ok: true, reserved: Number(existing["amount"]), remaining: Math.max(0, primary.limit - this.used(primary.key, period)) };
      }
      for (const b of buckets) {
        if (this.used(b.key, period) + amount > b.limit) {
          return { ok: false, reason: b.key === "global" ? "global_cap" : "quota_exceeded", remaining: Math.max(0, primary.limit - this.used(primary.key, period)) };
        }
      }
      for (const b of buckets) this.add(b.key, period, amount);
      this.sql.exec(
        `INSERT INTO reservations (id, buckets, period, amount, status, created_at) VALUES (?, ?, ?, ?, 'held', ?)`,
        id, JSON.stringify(buckets.map((b) => b.key)), period, amount, this.now().toISOString(),
      );
      return { ok: true, reserved: amount, remaining: Math.max(0, primary.limit - this.used(primary.key, period)) };
    });
  }

  /** Finalizes a held reservation. `actual` null = unknown cost, keep the full reservation. Never charges more than reserved. */
  settle(id: string, actual: number | null): void {
    this.finish(id, actual === null ? null : Math.max(0, Math.ceil(actual)), "settled");
  }

  /** Returns a held reservation in full, e.g. the provider failed before doing any work. */
  release(id: string): void {
    this.finish(id, 0, "released");
  }

  private finish(id: string, charge: number | null, status: "settled" | "released"): void {
    this.transaction(() => {
      const r = this.sql.exec(`SELECT buckets, period, amount, status FROM reservations WHERE id = ?`, id).toArray()[0];
      if (!r || r["status"] !== "held") return; // unknown or already finished: idempotent no-op
      const amount = Number(r["amount"]);
      const delta = charge === null ? 0 : charge - amount;
      if (delta !== 0) for (const key of JSON.parse(String(r["buckets"])) as string[]) this.add(key, String(r["period"]), delta);
      this.sql.exec(`UPDATE reservations SET status = ?, amount = ? WHERE id = ?`, status, amount + delta, id);
    });
  }

  usage(bucket: Bucket): { used: number; remaining: number; resetsAt: string } {
    const now = this.now();
    const used = this.used(bucket.key, periodOf(now));
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    return { used, remaining: Math.max(0, bucket.limit - used), resetsAt: next.toISOString() };
  }
}
