import {
  CommunityActionRequest, FEED_PAGE_SIZE, FeedQuery, Game, LEADERBOARD_SIZE, MAX_SHARED_ARTIFACT_CHARS, PostCreationRequest, SCHEMA_VERSION, ScoreRequest,
  type FeedResponse, type LeaderboardResponse, type LikeResponse, type PostCreationResponse, type ScoreResponse,
} from "@beyond/shared";
import { HttpError, apiError, json, readBody } from "../http.ts";
import { guestSession, ipBucket } from "../session.ts";
import { MAX_MODERATED_CHARS, artifactText, moderate } from "./moderate.ts";
import * as store from "./store.ts";

/** Community Hub routes under /api/v1/community/. Anonymous guests, moderated posts, daily abuse limits. */

export interface CommunityEnv {
  /** D1 database "beyond-community". */
  DB?: D1Database;
  /** Workers AI, used for Llama Guard moderation. Writes that need moderation are refused without it. */
  AI?: Ai;
  SESSION_SECRET: string;
}

async function digest(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 22);
}

async function check(ai: Ai, text: string): Promise<void> {
  if (text.length > MAX_MODERATED_CHARS) throw new HttpError("invalid_input", "This has too much text to share.");
  const verdict = await moderate(ai, text);
  if (verdict === "unsafe") throw new HttpError("blocked_action", "This can't be shared because it may break the community guidelines.");
  if (verdict === "error") throw new HttpError("provider_unavailable", "Content checks are unavailable right now. Please try again later.");
}

function needAi(env: CommunityEnv): Ai {
  if (!env.AI) throw new HttpError("provider_unavailable", "Sharing is paused because content checks are not available.");
  return env.AI;
}

export async function handleCommunity(req: Request, env: CommunityEnv, path: string, now: Date = new Date()): Promise<Response> {
  if (!env.DB || !env.SESSION_SECRET) return apiError("provider_unavailable", "The community hub is not set up yet.");
  const session = await guestSession(req, env.SESSION_SECRET);
  const who: store.Who = { guest: await digest(`${env.SESSION_SECRET}:guest:${session.id}`), ip: await ipBucket(req, env.SESSION_SECRET) };
  let res: Response;
  try {
    res = await route(req, env.DB, env, path, who, now);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    res = apiError(err.code, err.message);
  }
  if (session.setCookie) res.headers.append("set-cookie", session.setCookie);
  return res;
}

async function route(req: Request, db: D1Database, env: CommunityEnv, path: string, who: store.Who, now: Date): Promise<Response> {
  const params = new URL(req.url).searchParams;
  switch (`${req.method} ${path}`) {
    case "GET /community/feed": {
      const q = FeedQuery.safeParse(Object.fromEntries(params));
      if (!q.success) throw new HttpError("invalid_input", "Invalid feed query.");
      const cut = q.data.cursor?.indexOf("_") ?? -1;
      const before = q.data.cursor && { at: Number(q.data.cursor.slice(0, cut)), id: q.data.cursor.slice(cut + 1) };
      const page = await store.feed(db, who.guest, { ...(q.data.kind && { kind: q.data.kind }), ...(before && { before }), limit: FEED_PAGE_SIZE });
      const body: FeedResponse = { schemaVersion: SCHEMA_VERSION, items: page.items, nextCursor: page.next };
      return json(body);
    }

    case "POST /community/creations": {
      const ai = needAi(env);
      const body = await readBody(req, PostCreationRequest);
      const artifact = JSON.stringify(body.artifact);
      if (artifact.length > MAX_SHARED_ARTIFACT_CHARS) throw new HttpError("invalid_input", "This creation is too large to share.");
      const id = await digest(`creation:${who.guest}:${body.requestId}`);
      const done = async (): Promise<Response | null> => {
        const creation = await store.findCreation(db, id, who.guest);
        return creation && json({ schemaVersion: SCHEMA_VERSION, creation } satisfies PostCreationResponse);
      };
      const repeat = await done();
      if (repeat) return repeat;
      const tooMany = new HttpError("quota_exceeded", `You can share ${store.LIMITS.guestPosts} creations a day. Try again tomorrow.`);
      const count = await store.countSince(db, "creations", who, store.dayStart(now));
      if (count.guest >= store.LIMITS.guestPosts || count.ip >= store.LIMITS.ipPosts) throw tooMany;
      await check(ai, `${body.nickname}\n${artifactText(body.artifact)}`);
      const row = { id, kind: body.artifact.kind, title: body.artifact.title, nickname: body.nickname, artifact };
      await store.insertCreation(db, row, who, now);
      const created = await done(); // null if the atomic re-check hit a limit
      if (!created) throw tooMany;
      return created;
    }

    case "GET /community/leaderboard": {
      const game = Game.safeParse(params.get("game"));
      if (!game.success) throw new HttpError("invalid_input", "Unknown game.");
      const [entries, mine] = await Promise.all([store.leaderboard(db, game.data, who.guest, LEADERBOARD_SIZE), store.myBest(db, game.data, who.guest)]);
      return json({ schemaVersion: SCHEMA_VERSION, game: game.data, entries, mine } satisfies LeaderboardResponse);
    }

    case "POST /community/scores": {
      const ai = needAi(env);
      const body = await readBody(req, ScoreRequest);
      const id = await digest(`score:${who.guest}:${body.requestId}`);
      const result = async (): Promise<Response> => {
        const mine = await store.myBest(db, body.game, who.guest);
        return json({ schemaVersion: SCHEMA_VERSION, best: mine?.best ?? body.score, rank: mine?.rank ?? 1 } satisfies ScoreResponse);
      };
      if (await store.scoreExists(db, id)) return result();
      const tooMany = new HttpError("quota_exceeded", `You can submit ${store.LIMITS.guestScores} scores a day. Try again tomorrow.`);
      const count = await store.countSince(db, "scores", who, store.dayStart(now));
      if (count.guest >= store.LIMITS.guestScores || count.ip >= store.LIMITS.ipScores) throw tooMany;
      await check(ai, body.nickname);
      await store.insertScore(db, { id, game: body.game, nickname: body.nickname, score: body.score }, who, now);
      if (!(await store.scoreExists(db, id))) throw tooMany; // the atomic re-check hit a limit
      return result();
    }
  }

  const action = req.method === "POST" ? /^\/community\/creations\/([A-Za-z0-9_-]{8,40})\/(like|report)$/.exec(path) : null;
  if (!action) throw new HttpError("invalid_input", "Not found.");
  await readBody(req, CommunityActionRequest);
  const id = action[1]!;
  if (action[2] === "like") {
    const r = await store.like(db, id, who, now);
    if (!r) throw new HttpError("invalid_input", "Creation not found.");
    if (!r.liked) throw new HttpError("quota_exceeded", "You've reached today's like limit. Try again tomorrow.");
    return json({ schemaVersion: SCHEMA_VERSION, ...r } satisfies LikeResponse);
  }
  const r = await store.report(db, id, who, now);
  if (!r) throw new HttpError("invalid_input", "Creation not found.");
  if (!r.reported) throw new HttpError("quota_exceeded", "You've reached today's report limit. Try again tomorrow.");
  return json({ schemaVersion: SCHEMA_VERSION, reported: true });
}
