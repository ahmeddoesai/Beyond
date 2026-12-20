import { z } from "zod";
import { Artifact, ArtifactKind } from "./artifacts.ts";
import { RequestId, SchemaVersion, text } from "./common.ts";

/** Community Hub wire shapes: /api/v1/community/*. Everything here is public, so it holds no ids of people. */

/** Public display name, stored with each post or score. Letters (any script), digits, space, _ and -. */
export const Nickname = z.string().trim().min(2).max(24).regex(/^[\p{L}\p{M}\p{N}_-]+(?: [\p{L}\p{M}\p{N}_-]+)*$/u, "invalid nickname");

export const CreationId = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/, "invalid id");

/** Opaque feed cursor: `<createdAt ms>_<id>` of the last item seen. */
export const FeedCursor = z.string().regex(/^\d{1,15}_[A-Za-z0-9_-]{8,40}$/, "invalid cursor");

export const FEED_PAGE_SIZE = 20;
/** Largest artifact the hub stores, as JSON. */
export const MAX_SHARED_ARTIFACT_CHARS = 32_000;

export const Creation = z.strictObject({
  id: CreationId,
  kind: ArtifactKind,
  title: text(120),
  nickname: Nickname,
  createdAt: z.iso.datetime(),
  likes: z.int().min(0),
  /** Whether the caller's guest session already liked it. */
  liked: z.boolean(),
  artifact: Artifact,
});
export type Creation = z.infer<typeof Creation>;

// GET /api/v1/community/feed?cursor=&kind=
export const FeedQuery = z.strictObject({ cursor: FeedCursor.optional(), kind: ArtifactKind.optional() });
export const FeedResponse = z.strictObject({
  schemaVersion: SchemaVersion,
  items: z.array(Creation).max(FEED_PAGE_SIZE),
  nextCursor: FeedCursor.nullable(),
});
export type FeedResponse = z.infer<typeof FeedResponse>;

// POST /api/v1/community/creations. Repeating a requestId returns the first post instead of a duplicate.
export const PostCreationRequest = z.strictObject({ requestId: RequestId, schemaVersion: SchemaVersion, nickname: Nickname, artifact: Artifact });
export type PostCreationRequest = z.infer<typeof PostCreationRequest>;
export const PostCreationResponse = z.strictObject({ schemaVersion: SchemaVersion, creation: Creation });
export type PostCreationResponse = z.infer<typeof PostCreationResponse>;

// POST /api/v1/community/creations/:id/like and /report take this body (JSON forces a CORS preflight cross-site).
export const CommunityActionRequest = z.strictObject({ schemaVersion: SchemaVersion });
export const LikeResponse = z.strictObject({ schemaVersion: SchemaVersion, likes: z.int().min(0), liked: z.boolean() });
export type LikeResponse = z.infer<typeof LikeResponse>;
export const ReportResponse = z.strictObject({ schemaVersion: SchemaVersion, reported: z.literal(true) });

export const Game = z.enum(["pong", "basketball", "bubbles", "hockey"]);
export type Game = z.infer<typeof Game>;
/** Scores above these are rejected as implausible. Games must keep their scoring under them. */
export const GAME_SCORE_MAX: Record<Game, number> = { pong: 200, basketball: 2_000, bubbles: 100_000, hockey: 200 };

// POST /api/v1/community/scores. Repeating a requestId does not add a second score.
export const ScoreRequest = z
  .strictObject({ requestId: RequestId, schemaVersion: SchemaVersion, game: Game, score: z.int().min(0), nickname: Nickname })
  .refine((s) => s.score <= GAME_SCORE_MAX[s.game], { message: "score is not plausible", path: ["score"] });
export type ScoreRequest = z.infer<typeof ScoreRequest>;
export const ScoreResponse = z.strictObject({ schemaVersion: SchemaVersion, best: z.int().min(0), rank: z.int().min(1) });
export type ScoreResponse = z.infer<typeof ScoreResponse>;

export const LEADERBOARD_SIZE = 20;
// GET /api/v1/community/leaderboard?game= : each guest's best score, highest first.
export const LeaderboardResponse = z.strictObject({
  schemaVersion: SchemaVersion,
  game: Game,
  entries: z.array(z.strictObject({ rank: z.int().min(1), nickname: Nickname, score: z.int().min(0), me: z.boolean() })).max(LEADERBOARD_SIZE),
  /** The caller's best and rank, also when outside the top list. */
  mine: z.strictObject({ best: z.int().min(0), rank: z.int().min(1) }).nullable(),
});
export type LeaderboardResponse = z.infer<typeof LeaderboardResponse>;
