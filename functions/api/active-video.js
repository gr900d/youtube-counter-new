
export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      throw new Error("データベースが設定されていません");
    }

    const active = await env.DB.prepare(`
      SELECT
        video_id,
        title,
        daily_start_hour,
        detected_at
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

    return Response.json(
      {
        videoId: active.video_id,
        title: active.title,
        dailyStartHour: active.daily_start_hour,
        detectedAt: active.detected_at
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );

  } catch (error) {
    console.error("active-video API error:", error);

    return Response.json(
      { error: error.message || "動画情報を取得できませんでした" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" }
      }
    );
  }
}
