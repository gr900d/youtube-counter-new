
const CHANNEL_ID = "UC1cHlPIE-kqiPvpyYz2O8rQ";
const JST_OFFSET = 9 * 60 * 60 * 1000;

export default {
  async scheduled(controller, env, ctx) {
    try {
      if (!env.DB || !env.YOUTUBE_API_KEY) {
        throw new Error("DBまたはAPIキーが未設定です");
      }

      // 実行予定時刻を日本時間に変換
      const jst = new Date(controller.scheduledTime + JST_OFFSET);
      const hour = jst.getUTCHours();
      const minute = jst.getUTCMinutes();

      // 検知時間帯と日次集計の開始時刻
      let dailyStartHour;

      if (hour === 18 && minute <= 10) {
        dailyStartHour = 18;
      } else if (hour === 19 && minute <= 10) {
        dailyStartHour = 19;
      } else if (hour === 20 && minute <= 15) {
        dailyStartHour = 20;
      } else {
        return;
      }

      // 現在の動画情報テーブル
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS active_video (
          id INTEGER PRIMARY KEY,
          video_id TEXT NOT NULL,
          channel_id TEXT NOT NULL,
          title TEXT NOT NULL,
          daily_start_hour INTEGER NOT NULL,
          detected_at INTEGER NOT NULL
        )
      `).run();

      // チャンネルのアップロード動画一覧を取得
      const uploadsPlaylistId =
        "UU" + CHANNEL_ID.substring(2);

      const url = new URL(
        "https://www.googleapis.com/youtube/v3/playlistItems"
      );

      url.searchParams.set("part", "snippet");
      url.searchParams.set("playlistId", uploadsPlaylistId);
      url.searchParams.set("maxResults", "1");
      url.searchParams.set("key", env.YOUTUBE_API_KEY);

      const response = await fetch(url);
      const data = await response.json();

      if (!response.ok || !data.items?.length) {
        throw new Error(
          data.error?.message || "新着動画の取得に失敗しました"
        );
      }

      const latestVideo = data.items[0].snippet;
      const videoId = latestVideo.resourceId.videoId;
      const title = latestVideo.title;

      // 現在登録されている動画と比較
      const current = await env.DB.prepare(
        "SELECT video_id FROM active_video WHERE id = 1"
      ).first();

      if (current?.video_id === videoId) {
        return;
      }

      // 集計開始時刻（日本時間）
      const startAt = Date.UTC(
        jst.getUTCFullYear(),
        jst.getUTCMonth(),
        jst.getUTCDate(),
        dailyStartHour,
        0,
        0
      ) - JST_OFFSET;

      // 公開時点の基準値を0回として保存
      await env.DB.prepare(`
        INSERT INTO view_samples
          (video_id, sampled_at, view_count)
        VALUES (?, ?, 0)
      `).bind(videoId, startAt).run();

      // 動画タイトルを保存
      await env.DB.prepare(`
        INSERT INTO video_info (video_id, title)
        VALUES (?, ?)
        ON CONFLICT(video_id)
        DO UPDATE SET title = excluded.title
      `).bind(videoId, title).run();

      // 表示対象の動画を更新
      await env.DB.prepare(`
        INSERT INTO active_video
          (id, video_id, channel_id, title,
           daily_start_hour, detected_at)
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
        controller.scheduledTime
      ).run();

      console.log("新着動画を検知しました:", videoId);

    } catch (error) {
      console.error("自動検知エラー:", error.message);
    }
  },

  async fetch() {
    return new Response("YouTube auto detector is running.");
  }
};
