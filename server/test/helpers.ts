// Test-only helpers: in-memory KV and a real SQLite-backed ledger via node:sqlite.
import { DatabaseSync } from "node:sqlite";
import { Ledger, type Sql } from "../src/ledger.ts";
import type { Env } from "../src/index.ts";

export function sqliteLedger(now?: () => Date): Ledger {
  const db = new DatabaseSync(":memory:");
  const sql: Sql = {
    exec(query, ...bindings) {
      const stmt = db.prepare(query);
      const rows = /^\s*SELECT/i.test(query) ? (stmt.all(...bindings) as Record<string, unknown>[]) : (stmt.run(...bindings), []);
      return { toArray: () => rows };
    },
  };
  const transaction = <T>(fn: () => T): T => {
    db.exec("BEGIN");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  return new Ledger(sql, transaction, now);
}

export function makeEnv(opts: { adminToken?: string; guestCredits?: number; globalCredits?: number; ai?: Ai } = {}): Env & { ledger: Ledger } {
  const store = new Map<string, string>();
  const kv = {
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  } as unknown as KVNamespace;
  const ledger = sqliteLedger();
  const env: Env & { ledger: Ledger } = {
    CONTROL: kv,
    LEDGER: { getByName: () => ledger } as unknown as Env["LEDGER"],
    SESSION_SECRET: "test-secret-not-real",
    GUEST_DAILY_CREDITS: String(opts.guestCredits ?? 20),
    GLOBAL_DAILY_CREDITS: String(opts.globalCredits ?? 150),
    ledger,
  };
  if (opts.adminToken !== undefined) env.ADMIN_TOKEN = opts.adminToken;
  if (opts.ai) env.AI = opts.ai;
  return env;
}
