
export async function onRequestGet({ env }) {
  try {
    if (!env.DB || !env.YOUTUBE_API_KEY) {
      throw new Error("DBまたはYouTube APIキーが設定されていません");
    }

    const active = await env.DB.prepare(`
      SELECT video_id, title, channel_id, daily_start_hour
      FROM active_video
      WHERE id = 1
    `).first();

    if (!active) {
      return Response.json(
        { error: "現在の動画がまだ登録されていません" },
        {
          status: 503,
          headers: { "Cache-Control": "no-store" }
        }
      );
    }

    const videoId = active.video_id;

    // 時刻はすべてミリ秒で統一
    const now = Date.now();

    const latest = await env.DB.prepare(`
      SELECT sampled_at, view_count
      FROM view_samples
      WHERE video_id = ?
      ORDER BY sampled_at DESC
      LIMIT 1
    `).bind(videoId).first();

    // 60秒以内なら保存済みデータを利用
    if (latest && now - Number(latest.sampled_at) < 60000) {
      return Response.json(
        {
          videoId,
          viewCount: latest.view_count,
          title: active.title,
          channelId: active.channel_id,
          dailyStartHour: active.daily_start_hour,
          updatedAt: latest.sampled_at
        },
        {
          headers: { "Cache-Control": "no-store" }
        }
      );
    }

    const youtubeUrl = new URL(
      "https://www.googleapis.com/youtube/v3/videos"
    );

    youtubeUrl.searchParams.set("part", "snippet,statistics");
    youtubeUrl.searchParams.set("id", videoId);
    youtubeUrl.searchParams.set("key", env.YOUTUBE_API_KEY);

    const response = await fetch(youtubeUrl);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error?.message || "YouTube APIの取得に失敗しました"
      );
    }

    const video = data.items?.[0];

    if (!video) {
      throw new Error("動画が見つかりませんでした");
    }

    const viewCount = Number(video.statistics.viewCount);
    const title = video.snippet.title;

    await env.DB.prepare(`
      INSERT INTO view_samples (video_id, sampled_at, view_count)
      VALUES (?, ?, ?)
    `).bind(videoId, now, viewCount).run();

    await env.DB.prepare(`
      INSERT INTO video_info (video_id, title)
      VALUES (?, ?)
      ON CONFLICT(video_id) DO UPDATE SET
        title = excluded.title
    `).bind(videoId, title).run();

    return Response.json(
      {
        videoId,
        viewCount,
        title,
        channelId: active.channel_id,
        dailyStartHour: active.daily_start_hour,
        updatedAt: now
      },
      {
        headers: { "Cache-Control": "no-store" }
      }
    );

  } catch (error) {
    console.error("stats API error:", error);

    return Response.json(
      { error: error.message || "再生回数を取得できませんでした" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" }
      }
    );
  }
}
