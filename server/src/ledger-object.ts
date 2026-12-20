import { DurableObject } from "cloudflare:workers";
import { Ledger, type Bucket, type ReserveResult } from "./ledger.ts";

/** Single global instance ("global") holds the whole ledger, so every check is serialized. */
export class LedgerObject extends DurableObject<unknown> {
  private readonly ledger: Ledger;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.ledger = new Ledger(ctx.storage.sql, (fn) => ctx.storage.transactionSync(fn));
  }

  reserve(id: string, buckets: Bucket[], amount: number): ReserveResult {
    return this.ledger.reserve(id, buckets, amount);
  }
  settle(id: string, actual: number | null): void {
    this.ledger.settle(id, actual);
  }
  release(id: string): void {
    this.ledger.release(id);
  }
  usage(bucket: Bucket): { used: number; remaining: number; resetsAt: string } {
    return this.ledger.usage(bucket);
  }
}
