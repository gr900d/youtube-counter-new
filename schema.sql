
CREATE TABLE IF NOT EXISTS view_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  sampled_at INTEGER NOT NULL,
  view_count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_view_samples_video_time
ON view_samples (video_id, sampled_at);

CREATE TABLE IF NOT EXISTS video_info (
  video_id TEXT PRIMARY KEY,
  title TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS active_video (
  id INTEGER PRIMARY KEY,
  video_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  title TEXT NOT NULL,
  daily_start_hour INTEGER NOT NULL,
  detected_at INTEGER NOT NULL
);
