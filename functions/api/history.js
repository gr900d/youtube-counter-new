
import { VIDEO_ID } from "../../config.js";

export async function onRequestGet({ env }) {
  try {
    const now = Date.now();
    const JST = 9 * 60 * 60 * 1000;
    const japanNow = new Date(now + JST);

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

    // 現在の動画と基準時刻を取得
    const active = await env.DB.prepare(
      `SELECT video_id, daily_start_hour
       FROM active_video WHERE id = 1`
    ).first();

    const currentVideoId = active?.video_id || VIDEO_ID;
    const dailyStartHour = active?.daily_start_hour ?? 20;

    // 今日の基準時刻（日本時間）
    let start = Date.UTC(
      japanNow.getUTCFullYear(),
      japanNow.getUTCMonth(),
      japanNow.getUTCDate(),
      dailyStartHour
    ) - JST;

    // 基準時刻より前なら前日を基準にする
    if (now < start) {
      start -= 24 * 60 * 60 * 1000;
    }

    // 最新の再生回数
    const latest = await env.DB.prepare(
      `SELECT view_count FROM view_samples
       WHERE video_id = ?
       ORDER BY sampled_at DESC LIMIT 1`
    ).bind(currentVideoId).first();

    // 基準時刻以降で最初の再生回数
    const dailyStart = await env.DB.prepare(
      `SELECT view_count FROM view_samples
       WHERE video_id = ? AND sampled_at >= ?
       ORDER BY sampled_at ASC LIMIT 1`
    ).bind(currentVideoId, start).first();

    // 1時間前に最も近い時点の再生回数
    const hourlyStart = await env.DB.prepare(
      `SELECT view_count FROM view_samples
       WHERE video_id = ? AND sampled_at <= ?
       ORDER BY sampled_at DESC LIMIT 1`
    ).bind(currentVideoId, now - 60 * 60 * 1000).first();

    const current = latest ? Number(latest.view_count) : null;

    return Response.json({
      videoId: currentVideoId,
      todayIncrease: current !== null && dailyStart
        ? Math.max(0, current - Number(dailyStart.view_count))
        : null,
      hourlyIncrease: current !== null && hourlyStart
        ? Math.max(0, current - Number(hourlyStart.view_count))
        : null
    }, {
      headers: { "Cache-Control": "no-store" }
    });

  } catch (error) {
    return Response.json(
      { error: "履歴の取得に失敗しました" },
      { status: 500 }
    );
  }
}
