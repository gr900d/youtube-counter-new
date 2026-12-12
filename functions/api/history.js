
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

    const JST_OFFSET = 9 * 60 * 60 * 1000;
    const now = Date.now();
    const jst = new Date(now + JST_OFFSET);

    // 今日の集計開始時刻
    let dailyStart =
      Date.UTC(
        jst.getUTCFullYear(),
        jst.getUTCMonth(),
        jst.getUTCDate(),
        dailyStartHour,
        0,
        0
      ) - JST_OFFSET;

    // まだ今日の開始時刻前なら、昨日の開始時刻を使う
    if (now < dailyStart) {
      dailyStart -= 24 * 60 * 60 * 1000;
    }

    const hourlyStart = now - 60 * 60 * 1000;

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
      `).bind(videoId, dailyStart),

      env.DB.prepare(`
        SELECT sampled_at, view_count
        FROM view_samples
        WHERE video_id = ? AND sampled_at <= ?
        ORDER BY sampled_at DESC
        LIMIT 1
      `).bind(videoId, hourlyStart)
    ]);

    const latest = results[0].results?.[0] ?? null;
    const daily = results[1].results?.[0] ?? null;
    const hourly = results[2].results?.[0] ?? null;

    const todayIncrease =
      daily && latest
        ? Math.max(
            0,
            Number(latest.view_count) - Number(daily.view_count)
          )
        : null;

    const hourlyIncrease =
      hourly && latest
        ? Math.max(
            0,
            Number(latest.view_count) - Number(hourly.view_count)
          )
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
