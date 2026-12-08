
import { VIDEO_ID } from "../../config.js";

export async function onRequestGet({ request, env }) {
  try {
    if (!env.YOUTUBE_API_KEY) {
      throw new Error("YouTube APIキーが設定されていません");
    }

    if (!env.DB) {
      throw new Error("D1データベースが設定されていません");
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
    const now = Date.now();

    await env.DB.prepare(
      `INSERT INTO view_samples (video_id, sampled_at, view_count)
       VALUES (?, ?, ?)`
    ).bind(VIDEO_ID, now, viewCount).run();

    return Response.json({
      videoId: VIDEO_ID,
      viewCount,
      title: video.snippet.title,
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
