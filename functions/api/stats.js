
import { VIDEO_ID } from "../../config.js";

export async function onRequestGet({ env }) {
  try {
    if (!env.YOUTUBE_API_KEY || !env.DB) {
      throw new Error("APIキーまたはD1の設定がありません");
    }

    const now = Date.now();

    const latest = await env.DB.prepare(
      `SELECT view_count, sampled_at
       FROM view_samples
       WHERE video_id = ?
       ORDER BY sampled_at DESC LIMIT 1`
    ).bind(VIDEO_ID).first();

    // 直近60秒以内のデータがあれば再利用
    if (latest && now - latest.sampled_at < 60000) {
      const cached = await env.DB.prepare(
        `SELECT title FROM video_info WHERE video_id = ?`
      ).bind(VIDEO_ID).first();

      return Response.json({
        videoId: VIDEO_ID,
        viewCount: latest.view_count,
        title: cached?.title || "動画の再生回数",
        updatedAt: latest.sampled_at
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "statistics,snippet");
    url.searchParams.set("id", VIDEO_ID);
    url.searchParams.set("key", env.YOUTUBE_API_KEY);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || !data.items?.length) {
      throw new Error(data.error?.message || "YouTube API取得エラー");
    }

    const video = data.items[0];
    const viewCount = Number(video.statistics.viewCount);

    await env.DB.prepare(
      `INSERT INTO view_samples (video_id, sampled_at, view_count)
       VALUES (?, ?, ?)`
    ).bind(VIDEO_ID, now, viewCount).run();

    await env.DB.prepare(
      `INSERT INTO video_info (video_id, title)
       VALUES (?, ?)
       ON CONFLICT(video_id) DO UPDATE SET title = excluded.title`
    ).bind(VIDEO_ID, video.snippet.title).run();

    return Response.json({
      videoId: VIDEO_ID,
      viewCount,
      title: video.snippet.title,
      channelId: video.snippet.channelId,
      updatedAt: now
    }, {
      headers: { "Cache-Control": "no-store" }
    });

  } catch (error) {
    return Response.json(
      { error: error.message || "データ取得エラー" },
      { status: 500 }
    );
  }
}
