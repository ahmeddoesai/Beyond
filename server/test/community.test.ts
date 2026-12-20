import { ApiError, FeedResponse, LeaderboardResponse, LikeResponse, PostCreationResponse, ScoreResponse, type Artifact } from "@beyond/shared";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { handleCommunity, type CommunityEnv } from "../src/community/index.ts";
import { locallyBlocked } from "../src/community/moderate.ts";
import { LIMITS } from "../src/community/store.ts";

// The real migration and SQL, run on in-memory SQLite behind the few D1 methods the store uses.
function memoryD1(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(fileURLToPath(new URL("../migrations/0001_community.sql", import.meta.url).href), "utf8"));
  const statement = (sql: string, args: SQLInputValue[] = []) => {
    const stmt = db.prepare(sql);
    const exec = () => /^\s*SELECT/i.test(sql) ? { results: stmt.all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(stmt.run(...args).changes) } };
    return {
      exec,
      bind: (...a: SQLInputValue[]) => statement(sql, a),
      first: async () => stmt.get(...args) ?? null,
      all: async () => exec(),
      run: async () => exec(),
    };
  };
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { exec: () => unknown }[]) => {
      db.exec("BEGIN");
      try {
        const out = list.map((s) => s.exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  } as unknown as D1Database;
}

type Guard = (text: string) => string | Promise<string>;
const fakeAi = (guard: Guard = () => "safe") => ({ run: async (_m: string, input: { messages: { content: string }[] }) => ({ response: await guard(input.messages[0]!.content) }) }) as unknown as Ai;

function setup(opts: { ai?: Ai | null; db?: D1Database | null } = {}) {
  const env: CommunityEnv = { SESSION_SECRET: "test-secret-not-real" };
  if (opts.db !== null) env.DB = opts.db ?? memoryD1();
  if (opts.ai !== null) env.AI = opts.ai ?? fakeAi();
  let now = new Date("2026-12-20T10:00:00Z");
  const cookies = new Map<string, string>();
  let ip = "203.0.113.1";
  const call = async (method: string, path: string, body?: unknown, guest = "a") => {
    const headers: Record<string, string> = { "cf-connecting-ip": ip };
    if (cookies.has(guest)) headers["cookie"] = cookies.get(guest)!;
    if (body !== undefined) headers["content-type"] = "application/json";
    const req = new Request(`https://app.test/api/v1${path}`, { method, headers, body: body === undefined ? null : JSON.stringify(body) });
    const res = await handleCommunity(req, env, new URL(req.url).pathname.slice("/api/v1".length), now);
    const set = res.headers.get("set-cookie");
    if (set) cookies.set(guest, set.split(";")[0]!);
    return res;
  };
  return {
    env,
    call,
    tick: (ms = 1) => (now = new Date(now.getTime() + ms)),
    setNow: (d: Date) => (now = d),
    setIp: (v: string) => (ip = v),
  };
}

let seq = 0;
const reqId = () => `req_${String(++seq).padStart(8, "0")}`;
const artifact = (title = "Solar system"): Artifact => ({
  version: 1, id: "a1", kind: "diagram", title,
  data: { layout: "flow", nodes: [{ id: "sun", label: "Sun" }, { id: "earth", label: "Earth" }], edges: [{ from: "sun", to: "earth" }] },
});
const post = (s: ReturnType<typeof setup>, opts: { title?: string; nickname?: string; guest?: string; requestId?: string } = {}) =>
  s.call("POST", "/community/creations", { requestId: opts.requestId ?? reqId(), schemaVersion: 1, nickname: opts.nickname ?? "Maya", artifact: artifact(opts.title) }, opts.guest);
const score = (s: ReturnType<typeof setup>, game: string, value: number, guest = "a", nickname = `Player ${guest}`) =>
  s.call("POST", "/community/scores", { requestId: reqId(), schemaVersion: 1, game, score: value, nickname }, guest);

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  const body = ApiError.parse(await res.json());
  expect(body.error.code).toBe(code);
  return body.error.message;
}

describe("community", () => {
  it("posts, lists and idempotently re-posts a creation", async () => {
    const s = setup();
    const requestId = reqId();
    const first = PostCreationResponse.parse(await (await post(s, { requestId })).json());
    expect(first.creation).toMatchObject({ title: "Solar system", nickname: "Maya", kind: "diagram", likes: 0, liked: false });
    const again = PostCreationResponse.parse(await (await post(s, { requestId })).json());
    expect(again.creation.id).toBe(first.creation.id);
    const feed = FeedResponse.parse(await (await s.call("GET", "/community/feed")).json());
    expect(feed.items.map((c) => c.id)).toEqual([first.creation.id]);
    expect(feed.nextCursor).toBeNull();
    expect(feed.items[0]!.artifact).toEqual(artifact());
  });

  it("rejects invalid input without echoing it", async () => {
    const s = setup();
    for (const nickname of ["a", "x".repeat(25), "<b>hi</b>", "two  spaces"]) await expectError(await post(s, { nickname }), 400, "invalid_input");
    const bad = { requestId: reqId(), schemaVersion: 1, nickname: "Maya", artifact: { ...artifact(), kind: "html", data: "<script>" } };
    const msg = await expectError(await s.call("POST", "/community/creations", bad), 400, "invalid_input");
    expect(msg).not.toContain("script");
    const wordy = { ...artifact(), data: { layout: "flow", nodes: Array.from({ length: 100 }, (_, i) => ({ id: `n${i}`, label: `${i} ${"long label ".repeat(7)}` })), edges: [] } };
    expect(await expectError(await s.call("POST", "/community/creations", { requestId: reqId(), schemaVersion: 1, nickname: "Maya", artifact: wordy }), 400, "invalid_input")).toMatch(/too much text/);
    await expectError(await s.call("GET", "/community/feed?cursor=1;DROP"), 400, "invalid_input");
    await expectError(await s.call("GET", "/community/feed?kind=html"), 400, "invalid_input");
    await expectError(await s.call("GET", "/community/leaderboard?game=chess"), 400, "invalid_input");
    await expectError(await score(s, "pong", 201), 400, "invalid_input");
    await expectError(await score(s, "pong", -1), 400, "invalid_input");
    await expectError(await s.call("POST", "/community/creations/short/like", { schemaVersion: 1 }), 400, "invalid_input");
    await expectError(await s.call("GET", "/community/nope"), 400, "invalid_input");
    // Writes need a JSON body, so a cross-site form can't trigger them.
    const form = await s.call("POST", "/community/creations/abcdefghijkl/like");
    await expectError(form, 400, "invalid_input");
  });

  it("accepts Arabic nicknames and trims them", async () => {
    const res = PostCreationResponse.parse(await (await post(setup(), { nickname: "  مريم_2 " })).json());
    expect(res.creation.nickname).toBe("مريم_2");
  });

  it("moderates fail-closed", async () => {
    const unsafe = setup({ ai: fakeAi((t) => (t.includes("Bad") ? "unsafe\nS10" : "safe")) });
    await expectError(await post(unsafe, { title: "Bad title" }), 403, "blocked_action");
    await expectError(await post(unsafe, { nickname: "Bad Name" }), 403, "blocked_action");
    const broken = setup({ ai: fakeAi(() => Promise.reject(new Error("model down"))) });
    await expectError(await post(broken, { title: "Unchecked one" }), 503, "provider_unavailable");
    const odd = setup({ ai: fakeAi(() => "maybe") });
    await expectError(await post(odd, { title: "Unclear verdict" }), 503, "provider_unavailable");
    const object = setup({ ai: { run: async () => ({ response: { safe: false, categories: ["S1"] } }) } as unknown as Ai });
    await expectError(await post(object, { title: "Object verdict" }), 403, "blocked_action");
    const none = setup({ ai: null });
    await expectError(await post(none), 503, "provider_unavailable");
    await expectError(await score(none, "pong", 3), 503, "provider_unavailable");
    expect((await none.call("GET", "/community/feed")).status).toBe(200);
    // Nothing unsafe was stored.
    expect(FeedResponse.parse(await (await unsafe.call("GET", "/community/feed")).json()).items).toEqual([]);
  });

  it("blocks obvious abuse and links locally", () => {
    for (const t of ["visit www.spam.example", "https://x.test", "free p0rn", "PORN"]) expect(locallyBlocked(t)).toBe(true);
    for (const t of ["Photosynthesis", "Grapes and peacocks", "Population 2026", "نظام شمسي"]) expect(locallyBlocked(t)).toBe(false);
  });

  it("returns 503 when the database is missing", async () => {
    await expectError(await setup({ db: null }).call("GET", "/community/feed"), 503, "provider_unavailable");
  });

  it("limits posts per guest and per IP per day", async () => {
    const s = setup();
    for (let i = 0; i < LIMITS.guestPosts; i++) expect((await post(s)).status).toBe(200);
    await expectError(await post(s), 429, "quota_exceeded");
    // Same IP, more guests: the IP cap applies.
    let ok = LIMITS.guestPosts;
    for (const g of ["b", "c", "d"]) for (let i = 0; i < LIMITS.guestPosts; i++) if ((await post(s, { guest: g })).status === 200) ok++;
    expect(ok).toBe(LIMITS.ipPosts);
    s.setNow(new Date("2026-12-21T00:00:01Z"));
    expect((await post(s)).status).toBe(200);
  });

  it("paginates the feed with a cursor and filters by kind", async () => {
    const s = setup();
    const ids: string[] = [];
    for (let g = 0; g < 5; g++) {
      s.setIp(`198.51.100.${g}`);
      for (let i = 0; i < 5; i++) {
        s.tick(i % 2); // some share a timestamp, to exercise the id tie-break
        ids.push(PostCreationResponse.parse(await (await post(s, { guest: `g${g}`, title: `Item ${g}-${i}` })).json()).creation.id);
      }
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: FeedResponse = FeedResponse.parse(await (await s.call("GET", `/community/feed${cursor ? `?cursor=${cursor}` : ""}`)).json());
      seen.push(...page.items.map((c) => c.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(25);
    expect(new Set(seen).size).toBe(25);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(FeedResponse.parse(await (await s.call("GET", "/community/feed?kind=chart")).json()).items).toEqual([]);
    expect(FeedResponse.parse(await (await s.call("GET", "/community/feed?kind=diagram")).json()).items).toHaveLength(20);
  });

  it("counts likes once per guest and caps likes per day", async () => {
    const s = setup();
    const { creation } = PostCreationResponse.parse(await (await post(s)).json());
    const like = (guest: string) => s.call("POST", `/community/creations/${creation.id}/like`, { schemaVersion: 1 }, guest);
    expect(LikeResponse.parse(await (await like("b")).json())).toEqual({ schemaVersion: 1, likes: 1, liked: true });
    expect(LikeResponse.parse(await (await like("b")).json())).toEqual({ schemaVersion: 1, likes: 1, liked: true });
    expect(LikeResponse.parse(await (await like("c")).json()).likes).toBe(2);
    const feed = FeedResponse.parse(await (await s.call("GET", "/community/feed", undefined, "b")).json());
    expect(feed.items[0]).toMatchObject({ likes: 2, liked: true });
    expect(FeedResponse.parse(await (await s.call("GET", "/community/feed", undefined, "z")).json()).items[0]!.liked).toBe(false);
    await expectError(await s.call("POST", "/community/creations/abcdefghijkl/like", { schemaVersion: 1 }), 400, "invalid_input");

    // Daily cap per guest: make more creations from other guests/IPs, then like them all.
    const many: string[] = [];
    for (let g = 0; g < 7; g++) {
      s.setIp(`198.51.100.${g}`);
      for (let i = 0; i < 5; i++) many.push(PostCreationResponse.parse(await (await post(s, { guest: `p${g}` })).json()).creation.id);
    }
    s.setIp("203.0.113.9");
    let liked = 1; // "b" already liked one
    for (const id of many) if ((await s.call("POST", `/community/creations/${id}/like`, { schemaVersion: 1 }, "b")).status === 200) liked++;
    expect(liked).toBe(LIMITS.guestLikes);
  });

  it("hides a creation after reports from distinct guests", async () => {
    const s = setup();
    const { creation } = PostCreationResponse.parse(await (await post(s)).json());
    const reportAs = (guest: string) => s.call("POST", `/community/creations/${creation.id}/report`, { schemaVersion: 1 }, guest);
    for (const g of ["r1", "r1", "r1", "r2"]) expect((await reportAs(g)).status).toBe(200);
    expect(FeedResponse.parse(await (await s.call("GET", "/community/feed")).json()).items).toHaveLength(1);
    expect((await reportAs("r3")).status).toBe(200);
    expect(FeedResponse.parse(await (await s.call("GET", "/community/feed")).json()).items).toHaveLength(0);
    await expectError(await s.call("POST", `/community/creations/${creation.id}/like`, { schemaVersion: 1 }, "r4"), 400, "invalid_input");
  });

  it("ranks each guest's best score and highlights the caller", async () => {
    const s = setup();
    await score(s, "pong", 5, "a");
    s.tick();
    await score(s, "pong", 12, "a");
    s.tick();
    await score(s, "pong", 9, "b");
    s.tick();
    await score(s, "pong", 12, "c");
    await score(s, "basketball", 900, "d");
    const r = ScoreResponse.parse(await (await score(s, "pong", 1, "b")).json());
    expect(r).toEqual({ schemaVersion: 1, best: 9, rank: 3 });
    const board = LeaderboardResponse.parse(await (await s.call("GET", "/community/leaderboard?game=pong", undefined, "c")).json());
    expect(board.entries.map((e) => [e.rank, e.nickname, e.score, e.me])).toEqual([
      [1, "Player a", 12, false],
      [1, "Player c", 12, true],
      [3, "Player b", 9, false],
    ]);
    expect(board.mine).toEqual({ best: 12, rank: 1 });
    const empty = LeaderboardResponse.parse(await (await s.call("GET", "/community/leaderboard?game=hockey")).json());
    expect(empty).toMatchObject({ entries: [], mine: null });
  });

  it("keeps scores idempotent and caps them per day", async () => {
    const s = setup();
    const body = { requestId: reqId(), schemaVersion: 1, game: "bubbles", score: 50, nickname: "Sam" };
    for (let i = 0; i < 2; i++) expect((await s.call("POST", "/community/scores", body)).status).toBe(200);
    let ok = 1;
    for (let i = 0; i < LIMITS.guestScores + 2; i++) if ((await score(s, "bubbles", i, "a", "Sam")).status === 200) ok++;
    expect(ok).toBe(LIMITS.guestScores);
    await expectError(await score(s, "bubbles", 1, "a", "Sam"), 429, "quota_exceeded");
  });
});
