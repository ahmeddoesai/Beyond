import type { Artifact, ArtifactKind, Creation, Game } from "@beyond/shared";

/**
 * Community repository over D1 (schema: server/migrations/0001_community.sql).
 * Limits are re-checked inside the writing statement, so concurrent requests can't overshoot them.
 * Tests run these same statements against in-memory SQLite.
 */

export const LIMITS = {
  guestPosts: 5,
  ipPosts: 15,
  guestLikes: 30,
  ipLikes: 120,
  ipReports: 20,
  hideAfterReports: 3,
  guestScores: 30,
  ipScores: 120,
} as const;

export interface Who {
  guest: string;
  ip: string;
}

export function dayStart(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

type CreationRow = { id: string; kind: ArtifactKind; title: string; nickname: string; artifact: string; created_at: number; likes: number; liked: number };

const CREATION_COLUMNS = `id, kind, title, nickname, artifact, created_at, likes,
  EXISTS (SELECT 1 FROM likes l WHERE l.creation_id = c.id AND l.guest_hash = ?1) AS liked`;

function toCreation(r: CreationRow): Creation {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    nickname: r.nickname,
    createdAt: new Date(r.created_at).toISOString(),
    likes: r.likes,
    liked: r.liked === 1,
    // Validated before it was stored; the client validates again before rendering.
    artifact: JSON.parse(r.artifact) as Artifact,
  };
}

export async function findCreation(db: D1Database, id: string, viewer: string): Promise<Creation | null> {
  const row = await db.prepare(`SELECT ${CREATION_COLUMNS} FROM creations c WHERE id = ?2 AND hidden = 0`).bind(viewer, id).first<CreationRow>();
  return row ? toCreation(row) : null;
}

/** Newest first. `before` is the (createdAt, id) of the last item already shown. */
export async function feed(db: D1Database, viewer: string, opts: { kind?: ArtifactKind; before?: { at: number; id: string }; limit: number }): Promise<{ items: Creation[]; next: string | null }> {
  const { results } = await db
    .prepare(
      `SELECT ${CREATION_COLUMNS} FROM creations c
       WHERE hidden = 0 AND (?2 IS NULL OR kind = ?2) AND (?3 IS NULL OR created_at < ?3 OR (created_at = ?3 AND id < ?4))
       ORDER BY created_at DESC, id DESC LIMIT ?5`,
    )
    .bind(viewer, opts.kind ?? null, opts.before?.at ?? null, opts.before?.id ?? null, opts.limit + 1)
    .all<CreationRow>();
  const page = results.slice(0, opts.limit);
  const last = page.at(-1);
  return { items: page.map(toCreation), next: results.length > opts.limit && last ? `${last.created_at}_${last.id}` : null };
}

export async function countSince(db: D1Database, table: "creations" | "scores", who: Who, since: number): Promise<{ guest: number; ip: number }> {
  const row = await db
    .prepare(`SELECT (SELECT COUNT(*) FROM ${table} WHERE guest_hash = ?1 AND created_at >= ?3) AS guest, (SELECT COUNT(*) FROM ${table} WHERE ip_hash = ?2 AND created_at >= ?3) AS ip`)
    .bind(who.guest, who.ip, since)
    .first<{ guest: number; ip: number }>();
  return row ?? { guest: 0, ip: 0 };
}

/** Inserts nothing when a daily limit was reached or the id already exists. */
export async function insertCreation(db: D1Database, c: { id: string; kind: ArtifactKind; title: string; nickname: string; artifact: string }, who: Who, now: Date): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO creations (id, kind, title, nickname, artifact, guest_hash, ip_hash, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
       WHERE (SELECT COUNT(*) FROM creations WHERE guest_hash = ?6 AND created_at >= ?9) < ?10
         AND (SELECT COUNT(*) FROM creations WHERE ip_hash = ?7 AND created_at >= ?9) < ?11`,
    )
    .bind(c.id, c.kind, c.title, c.nickname, c.artifact, who.guest, who.ip, now.getTime(), dayStart(now), LIMITS.guestPosts, LIMITS.ipPosts)
    .run();
}

/** Idempotent. Null when the creation doesn't exist or is hidden; liked=false means today's like limit stopped it. */
export async function like(db: D1Database, id: string, who: Who, now: Date): Promise<{ likes: number; liked: boolean } | null> {
  const [, , read] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO likes (creation_id, guest_hash, ip_hash, created_at)
         SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM creations WHERE id = ?1 AND hidden = 0)
           AND (SELECT COUNT(*) FROM likes WHERE guest_hash = ?2 AND created_at >= ?5) < ?6
           AND (SELECT COUNT(*) FROM likes WHERE ip_hash = ?3 AND created_at >= ?5) < ?7`,
      )
      .bind(id, who.guest, who.ip, now.getTime(), dayStart(now), LIMITS.guestLikes, LIMITS.ipLikes),
    db.prepare(`UPDATE creations SET likes = (SELECT COUNT(*) FROM likes WHERE creation_id = ?1) WHERE id = ?1`).bind(id),
    db.prepare(`SELECT likes, EXISTS (SELECT 1 FROM likes WHERE creation_id = ?1 AND guest_hash = ?2) AS liked FROM creations WHERE id = ?1 AND hidden = 0`).bind(id, who.guest),
  ]);
  const row = read?.results[0] as { likes: number; liked: number } | undefined;
  return row ? { likes: row.likes, liked: row.liked === 1 } : null;
}

/** Idempotent per guest. Hides the creation once enough distinct guests reported it. */
export async function report(db: D1Database, id: string, who: Who, now: Date): Promise<{ reported: boolean } | null> {
  const [, , read] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO reports (creation_id, guest_hash, ip_hash, created_at)
         SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM creations WHERE id = ?1)
           AND (SELECT COUNT(*) FROM reports WHERE ip_hash = ?3 AND created_at >= ?5) < ?6`,
      )
      .bind(id, who.guest, who.ip, now.getTime(), dayStart(now), LIMITS.ipReports),
    db
      .prepare(
        `UPDATE creations SET reports = (SELECT COUNT(*) FROM reports WHERE creation_id = ?1),
           hidden = CASE WHEN (SELECT COUNT(*) FROM reports WHERE creation_id = ?1) >= ?2 THEN 1 ELSE hidden END
         WHERE id = ?1`,
      )
      .bind(id, LIMITS.hideAfterReports),
    db.prepare(`SELECT EXISTS (SELECT 1 FROM reports WHERE creation_id = ?1 AND guest_hash = ?2) AS reported FROM creations WHERE id = ?1`).bind(id, who.guest),
  ]);
  const row = read?.results[0] as { reported: number } | undefined;
  return row ? { reported: row.reported === 1 } : null;
}

export async function scoreExists(db: D1Database, id: string): Promise<boolean> {
  return (await db.prepare(`SELECT 1 FROM scores WHERE id = ?1`).bind(id).first()) !== null;
}

/** Inserts nothing when a daily limit was reached or the id already exists. */
export async function insertScore(db: D1Database, s: { id: string; game: Game; nickname: string; score: number }, who: Who, now: Date): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO scores (id, game, nickname, score, guest_hash, ip_hash, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
       WHERE (SELECT COUNT(*) FROM scores WHERE guest_hash = ?5 AND created_at >= ?8) < ?9
         AND (SELECT COUNT(*) FROM scores WHERE ip_hash = ?6 AND created_at >= ?8) < ?10`,
    )
    .bind(s.id, s.game, s.nickname, s.score, who.guest, who.ip, now.getTime(), dayStart(now), LIMITS.guestScores, LIMITS.ipScores)
    .run();
}

/** The guest's best score and its competition rank (1 + guests with a strictly better best). */
export async function myBest(db: D1Database, game: Game, guest: string): Promise<{ best: number; rank: number } | null> {
  return db
    .prepare(
      `SELECT best, 1 + (SELECT COUNT(*) FROM (SELECT MAX(score) AS b FROM scores WHERE game = ?1 GROUP BY guest_hash) WHERE b > best) AS rank
       FROM (SELECT MAX(score) AS best FROM scores WHERE game = ?1 AND guest_hash = ?2) WHERE best IS NOT NULL`,
    )
    .bind(game, guest)
    .first<{ best: number; rank: number }>();
}

/** Each guest's best, highest first; ties go to whoever got there first. */
export async function leaderboard(db: D1Database, game: Game, viewer: string, limit: number): Promise<{ rank: number; nickname: string; score: number; me: boolean }[]> {
  // SQLite returns the bare columns (nickname, created_at) from the row holding MAX(score).
  const { results } = await db
    .prepare(`SELECT guest_hash, nickname, MAX(score) AS score, created_at FROM scores WHERE game = ?1 GROUP BY guest_hash ORDER BY score DESC, created_at ASC LIMIT ?2`)
    .bind(game, limit)
    .all<{ guest_hash: string; nickname: string; score: number }>();
  let rank = 0;
  return results.map((r, i) => {
    if (i === 0 || r.score !== results[i - 1]!.score) rank = i + 1;
    return { rank, nickname: r.nickname, score: r.score, me: r.guest_hash === viewer };
  });
}
