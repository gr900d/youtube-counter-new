
import { VIDEO_ID } from "../../config.js";

export async function onRequestGet({ env }) {
  try {
    if (!env.YOUTUBE_API_KEY || !env.DB) {
      throw new Error("APIキーまたはD1の設定がありません");
    }

    const now = Date.now();

    // 自動切り替え用テーブルを準備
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

    // 現在の表示対象動画を取得
    const active = await env.DB.prepare(
      `SELECT video_id, title, daily_start_hour
       FROM active_video WHERE id = 1`
    ).first();

    // 自動検知前は従来の動画IDを使用
    const currentVideoId = active?.video_id || VIDEO_ID;
    const dailyStartHour = active?.daily_start_hour ?? 20;

    // 直近の再生回数を取得
    const latest = await env.DB.prepare(
      `SELECT view_count, sampled_at
       FROM view_samples
       WHERE video_id = ?
       ORDER BY sampled_at DESC LIMIT 1`
    ).bind(currentVideoId).first();

    // 60秒以内のデータは再利用
    if (latest && now - latest.sampled_at < 60000) {
      const cached = await env.DB.prepare(
        `SELECT title FROM video_info WHERE video_id = ?`
      ).bind(currentVideoId).first();

      return Response.json({
        videoId: currentVideoId,
        viewCount: latest.view_count,
        title: active?.title || cached?.title || "動画の再生回数",
        dailyStartHour,
        updatedAt: latest.sampled_at
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    // YouTube APIから最新情報を取得
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "statistics,snippet");
    url.searchParams.set("id", currentVideoId);
    url.searchParams.set("key", env.YOUTUBE_API_KEY);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || !data.items?.length) {
      throw new Error(data.error?.message || "YouTube API取得エラー");
    }

    const video = data.items[0];
    const viewCount = Number(video.statistics.viewCount);
    const title = video.snippet.title;

    // 再生回数を履歴に保存
    await env.DB.prepare(
      `INSERT INTO view_samples (video_id, sampled_at, view_count)
       VALUES (?, ?, ?)`
    ).bind(currentVideoId, now, viewCount).run();

    await env.DB.prepare(
      `INSERT INTO video_info (video_id, title)
       VALUES (?, ?)
       ON CONFLICT(video_id) DO UPDATE SET title = excluded.title`
    ).bind(currentVideoId, title).run();

    return Response.json({
      videoId: currentVideoId,
      viewCount,
      title,
      channelId: video.snippet.channelId,
      dailyStartHour,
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
