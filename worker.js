
const CHANNEL_ID = "UC1cHlPIE-kqiPvpyYz2O8rQ";
const JST_OFFSET = 9 * 60 * 60 * 1000;

// 土曜日の指定時間帯に動画検知を行う
function shouldDetectVideo(scheduledTime) {
  const jst = new Date(scheduledTime + JST_OFFSET);

  if (jst.getUTCDay() !== 6) return false;

  const hour = jst.getUTCHours();
  const minute = jst.getUTCMinutes();

  return (
    (hour === 17 && minute <= 10) ||
    (hour === 18 && minute <= 10) ||
    (hour === 19 && minute <= 10) ||
    (hour === 20 && minute <= 15)
  );
}

// 必要なテーブルを確認
async function ensureTables(env) {
  await env.DB.batch([
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS active_video (
        id INTEGER PRIMARY KEY,
        video_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        title TEXT NOT NULL,
        daily_start_hour INTEGER NOT NULL,
        detected_at INTEGER NOT NULL
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS view_samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        video_id TEXT NOT NULL,
        sampled_at INTEGER NOT NULL,
        view_count INTEGER NOT NULL
      )
    `),
    env.DB.prepare(`
      CREATE INDEX IF NOT EXISTS idx_view_samples_video_time
      ON view_samples(video_id, sampled_at)
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS video_info (
        video_id TEXT PRIMARY KEY,
        title TEXT NOT NULL
      )
    `)
  ]);
}

// 土曜日の指定時間帯に新しい動画を検知
async function detectActiveVideo(env, scheduledTime) {
  const jst = new Date(scheduledTime + JST_OFFSET);

  // チャンネルの最新50件の動画IDを取得
  const uploadsPlaylistId = "UU" + CHANNEL_ID.substring(2);

  const playlistUrl = new URL(
    "https://www.googleapis.com/youtube/v3/playlistItems"
  );

  playlistUrl.searchParams.set("part", "snippet");
  playlistUrl.searchParams.set("playlistId", uploadsPlaylistId);
  playlistUrl.searchParams.set("maxResults", "50");
  playlistUrl.searchParams.set("key", env.YOUTUBE_API_KEY);

  const playlistResponse = await fetch(playlistUrl);
  const playlistData = await playlistResponse.json();

  if (!playlistResponse.ok) {
    throw new Error(
      playlistData.error?.message || "Uploads一覧の取得エラー"
    );
  }

  const videoIds = (playlistData.items || [])
    .map(item => item.snippet?.resourceId?.videoId)
    .filter(Boolean);

  if (videoIds.length === 0) {
    console.log("動画が見つかりませんでした");
    return;
  }

  // 動画本体から公開日時を取得
  const videosUrl = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  videosUrl.searchParams.set("part", "snippet");
  videosUrl.searchParams.set("id", videoIds.join(","));
  videosUrl.searchParams.set("key", env.YOUTUBE_API_KEY);

  const videosResponse = await fetch(videosUrl);
  const videosData = await videosResponse.json();

  if (!videosResponse.ok) {
    throw new Error(
      videosData.error?.message || "動画情報の取得エラー"
    );
  }

  // 日本時間の土曜日17:00～20:15に公開された動画を抽出
  const candidates = (videosData.items || [])
    .filter(video => {
      if (video.snippet?.channelId !== CHANNEL_ID) return false;

      const published = new Date(
        new Date(video.snippet.publishedAt).getTime() + JST_OFFSET
      );

      const sameDay =
        published.getUTCFullYear() === jst.getUTCFullYear() &&
        published.getUTCMonth() === jst.getUTCMonth() &&
        published.getUTCDate() === jst.getUTCDate();

      const publishHour = published.getUTCHours();
      const publishMinute = published.getUTCMinutes();

      return (
        sameDay &&
        publishHour >= 17 &&
        (publishHour < 20 ||
          (publishHour === 20 && publishMinute <= 15))
      );
    })
    .sort((a, b) =>
      new Date(b.snippet.publishedAt).getTime() -
      new Date(a.snippet.publishedAt).getTime()
    );

  if (candidates.length === 0) {
    console.log("対象時間に公開された動画はまだありません");
    return;
  }

  // 最も新しい動画を選択
  const video = candidates[0];
  const videoId = video.id;
  const title = video.snippet.title;

  const published = new Date(
    new Date(video.snippet.publishedAt).getTime() + JST_OFFSET
  );

  const dailyStartHour = published.getUTCHours();

  const current = await env.DB.prepare(
    "SELECT video_id FROM active_video WHERE id = 1"
  ).first();

  if (current?.video_id === videoId) {
    console.log("すでに登録済み:", videoId);
    return;
  }

  // 公開日の基準時刻に再生回数0の基準点を保存
  const startAt =
    Date.UTC(
      jst.getUTCFullYear(),
      jst.getUTCMonth(),
      jst.getUTCDate(),
      dailyStartHour,
      0,
      0
    ) - JST_OFFSET;

  await env.DB.prepare(`
    INSERT INTO view_samples (video_id, sampled_at, view_count)
    VALUES (?, ?, 0)
  `).bind(videoId, startAt).run();

  await env.DB.prepare(`
    INSERT OR REPLACE INTO video_info (video_id, title)
    VALUES (?, ?)
  `).bind(videoId, title).run();

  await env.DB.prepare(`
    INSERT INTO active_video
      (id, video_id, channel_id, title, daily_start_hour, detected_at)
    VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      video_id = excluded.video_id,
      channel_id = excluded.channel_id,
      title = excluded.title,
      daily_start_hour = excluded.daily_start_hour,
      detected_at = excluded.detected_at
  `).bind(
    videoId,
    CHANNEL_ID,
    title,
    dailyStartHour,
    scheduledTime
  ).run();

  console.log("新しい動画を登録しました:", videoId, title);
}

// 現在の動画の再生回数を取得してD1に保存
async function saveCurrentViewCount(env) {
  const active = await env.DB.prepare(`
    SELECT video_id
    FROM active_video
    WHERE id = 1
  `).first();

  if (!active) {
    console.log("現在の対象動画がまだ登録されていません");
    return;
  }

  const videoId = active.video_id;

  const videosUrl = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  videosUrl.searchParams.set("part", "statistics");
  videosUrl.searchParams.set("id", videoId);
  videosUrl.searchParams.set("key", env.YOUTUBE_API_KEY);

  const response = await fetch(videosUrl);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || "再生回数の取得エラー"
    );
  }

  const video = data.items?.[0];

  if (!video) {
    throw new Error("対象動画の情報が取得できませんでした");
  }

  const viewCount = Number(video.statistics?.viewCount);

  if (!Number.isSafeInteger(viewCount) || viewCount < 0) {
    throw new Error("再生回数が正しく取得できませんでした");
  }

  // 実際に取得した時刻を保存
  const sampledAt = Date.now();

  await env.DB.prepare(`
    INSERT INTO view_samples (video_id, sampled_at, view_count)
    VALUES (?, ?, ?)
  `).bind(
    videoId,
    sampledAt,
    viewCount
  ).run();

  console.log(
    "再生回数を保存しました:",
    videoId,
    viewCount,
    sampledAt
  );
}

export default {
  async scheduled(controller, env, ctx) {
    if (!env.DB || !env.YOUTUBE_API_KEY) {
      console.error("DBまたはAPIキーが未設定です");
      return;
    }

    try {
      await ensureTables(env);

      // 指定時間帯だけ新しい動画を検知
      if (shouldDetectVideo(controller.scheduledTime)) {
        try {
          await detectActiveVideo(env, controller.scheduledTime);
        } catch (error) {
          // 動画検知に失敗しても、再生回数の保存は続ける
          console.error("動画検知エラー:", error);
        }
      }

      // 毎分、現在の動画の再生回数を保存
      try {
        await saveCurrentViewCount(env);
      } catch (error) {
        console.error("再生回数保存エラー:", error);
      }

    } catch (error) {
      console.error("Worker実行エラー:", error);
    }
  },

  async fetch() {
    return new Response("YouTube auto detector is running.");
  }
};
