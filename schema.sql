
CREATE TABLE IF NOT EXISTS view_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  sampled_at INTEGER NOT NULL,
  view_count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_view_samples_video_time
ON view_samples (video_id, sampled_at);
