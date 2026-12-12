
export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      throw new Error("データベースが設定されていません");
    }

    const active = await env.DB.prepare(`
      SELECT video_id, daily_start_hour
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
    const dailyStartHour = Number(active.daily_start_hour ?? 20);

    // 日本時間の今日の開始時刻を計算
    const JST_OFFSET = 9 * 60 * 60 * 1000;
    const now = Date.now();
    const jst = new Date(now + JST_OFFSET);

    const dailyStart =
      Date.UTC(
        jst.getUTCFullYear(),
        jst.getUTCMonth(),
        jst.getUTCDate(),
        dailyStartHour,
        0,
        0
      ) - JST_OFFSET;

    const hourlyStart = now - 60 * 60 * 1000;

    // 3つの履歴をまとめて取得
    const results = await env.DB.batch([
      env.DB.prepare(`
        SELECT sampled_at, view_count
        FROM view_samples
        WHERE video_id = ?
        ORDER BY sampled_at DESC
        LIMIT 1
      `).bind(videoId),

      env.DB.prepare(`
        SELECT sampled_at, view_count
        FROM view_samples
        WHERE video_id = ? AND sampled_at <= ?
        ORDER BY sampled_at DESC
        LIMIT 1
      `).bind(videoId, Math.floor(dailyStart / 1000)),

      env.DB.prepare(`
        SELECT sampled_at, view_count
        FROM view_samples
        WHERE video_id = ? AND sampled_at <= ?
        ORDER BY sampled_at DESC
        LIMIT 1
      `).bind(videoId, Math.floor(hourlyStart / 1000))
    ]);

    const latest = results[0].results?.[0] ?? null;
    const daily = results[1].results?.[0] ?? null;
    const hourly = results[2].results?.[0] ?? null;

    const latestCount = latest ? Number(latest.view_count) : null;

    const todayIncrease =
      daily && latest
        ? Math.max(0, latestCount - Number(daily.view_count))
        : null;

    const hourlyIncrease =
      hourly && latest
        ? Math.max(0, latestCount - Number(hourly.view_count))
        : null;

    return Response.json(
      {
        videoId,
        todayIncrease,
        hourlyIncrease
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );

  } catch (error) {
    console.error("history API error:", error);

    return Response.json(
      { error: error.message || "履歴を取得できませんでした" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" }
      }
    );
  }
}
