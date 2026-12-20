-- Community Hub. Times are Unix ms. guest_hash and ip_hash are salted hashes: no raw ids or IPs.
CREATE TABLE creations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  nickname TEXT NOT NULL,
  artifact TEXT NOT NULL, -- validated Artifact JSON
  guest_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX creations_feed ON creations (hidden, created_at DESC, id DESC);
CREATE INDEX creations_guest ON creations (guest_hash, created_at);
CREATE INDEX creations_ip ON creations (ip_hash, created_at);

CREATE TABLE likes (
  creation_id TEXT NOT NULL,
  guest_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (creation_id, guest_hash)
);
CREATE INDEX likes_guest ON likes (guest_hash, created_at);
CREATE INDEX likes_ip ON likes (ip_hash, created_at);

CREATE TABLE reports (
  creation_id TEXT NOT NULL,
  guest_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (creation_id, guest_hash)
);
CREATE INDEX reports_ip ON reports (ip_hash, created_at);

CREATE TABLE scores (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  guest_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX scores_board ON scores (game, score DESC);
CREATE INDEX scores_guest ON scores (guest_hash, created_at);
CREATE INDEX scores_ip ON scores (ip_hash, created_at);
