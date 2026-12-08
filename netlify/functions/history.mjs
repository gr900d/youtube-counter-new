
import { getStore } from "@netlify/blobs";

const JAPAN_OFFSET = 9 * 60 * 60 * 1000;

function getVideoId() {
  const videoUrl = process.env.YOUTUBE_VIDEO_URL ||
    "https://www.youtube.com/watch?v=TfvYFX06Mes";

  const parsed = new URL(videoUrl);
  const id = parsed.hostname === "youtu.be"
    ? parsed.pathname.slice(1)
    : parsed.searchParams.get("v");

  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) {
    throw new Error("動画URLが正しくありません");
  }

  return id;
}

export default async (request) => {
  try {
    const videoId = getVideoId();
    const url = new URL(request.url);
    const currentCount = Number(url.searchParams.get("viewCount"));

    if (!Number.isSafeInteger(currentCount) || currentCount < 0) {
      return new Response(
        JSON.stringify({ error: "再生回数が正しくありません" }),
        { status: 400 }
      );
    }

    const store = getStore("youtube-view-history");
    const now = Date.now();

    const saved = await store.get(videoId, { type: "json" });
    const history = saved && Array.isArray(saved.history)
      ? saved.history
      : [];

    history.push({ time: now, count: currentCount });

    const cutoff = now - 26 * 60 * 60 * 1000;
    const recentHistory = history.filter(
      item => item.time >= cutoff && Number.isFinite(item.count)
    );

    await store.setJSON(videoId, { history: recentHistory });

    // 日本時間の20:00を当日の基準時刻にする
    const japanNow = new Date(now + JAPAN_OFFSET);
    let resetTime = Date.UTC(
      japanNow.getUTCFullYear(),
      japanNow.getUTCMonth(),
      japanNow.getUTCDate(),
      20
    ) - JAPAN_OFFSET;

    if (now < resetTime) {
      resetTime -= 24 * 60 * 60 * 1000;
    }

    const resetRecord = recentHistory.find(
      item => item.time >= resetTime
    );

    // 1時間以上前の最新記録を基準にする
    const oneHourAgo = now - 60 * 60 * 1000;
    const hourlyRecord = recentHistory
      .filter(item => item.time <= oneHourAgo)
      .sort((a, b) => b.time - a.time)[0];

    return new Response(
      JSON.stringify({
        todayIncrease: resetRecord
          ? Math.max(0, currentCount - resetRecord.count)
          : null,
        hourlyIncrease: hourlyRecord
          ? Math.max(0, currentCount - hourlyRecord.count)
          : null
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    console.error("History function error:", error);

    return new Response(
      JSON.stringify({
        error: "履歴の保存中にエラーが発生しました"
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      }
    );
  }
};
