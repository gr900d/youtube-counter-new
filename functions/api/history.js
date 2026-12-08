
import { VIDEO_ID } from "../../config.js";

export async function onRequestGet({ env }) {
  try {
    const now = Date.now();
    const JST = 9 * 60 * 60 * 1000;
    const japanNow = new Date(now + JST);

    let start = Date.UTC(
      japanNow.getUTCFullYear(),
      japanNow.getUTCMonth(),
      japanNow.getUTCDate(),
      20
    ) - JST;

    if (now < start) start -= 24 * 60 * 60 * 1000;

    const latest = await env.DB.prepare(
      `SELECT view_count FROM view_samples
       WHERE video_id = ?
       ORDER BY sampled_at DESC LIMIT 1`
    ).bind(VIDEO_ID).first();

    const dailyStart = await env.DB.prepare(
      `SELECT view_count FROM view_samples
       WHERE video_id = ? AND sampled_at >= ?
       ORDER BY sampled_at ASC LIMIT 1`
    ).bind(VIDEO_ID, start).first();

    const hourlyStart = await env.DB.prepare(
      `SELECT view_count FROM view_samples
       WHERE video_id = ? AND sampled_at <= ?
       ORDER BY sampled_at DESC LIMIT 1`
    ).bind(VIDEO_ID, now - 60 * 60 * 1000).first();

    const current = latest ? Number(latest.view_count) : null;

    return Response.json({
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
