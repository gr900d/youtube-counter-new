
import { getStore } from "@netlify/blobs";

const VIDEO_ID = "TfvYFX06Mes";
const JAPAN_OFFSET = 9 * 60 * 60 * 1000;

export default async (request, context) => {
  try {
    const apiKey = process.env.YOUTUBE_API_KEY;

    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "APIキーが設定されていません" }),
        { status: 500 }
      );
    }

    const store = getStore("youtube-view-history");

    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "statistics");
    url.searchParams.set("id", VIDEO_ID);
    url.searchParams.set("key", apiKey);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || !data.items || data.items.length === 0) {
      throw new Error("YouTube APIから再生回数を取得できませんでした");
    }

    const currentCount = Number(data.items[0].statistics.viewCount);
    const now = Date.now();

    const saved = await store.get(VIDEO_ID, { type: "json" });
    const history = saved && Array.isArray(saved.history)
      ? saved.history
      : [];

    history.push({ time: now, count: currentCount });

    const cutoff = now - 25 * 60 * 60 * 1000;
    const recentHistory = history.filter(item => item.time >= cutoff);

    await store.setJSON(VIDEO_ID, { history: recentHistory });

    const japanNow = new Date(now + JAPAN_OFFSET);
    const japanMidnight = Date.UTC(
      japanNow.getUTCFullYear(),
      japanNow.getUTCMonth(),
      japanNow.getUTCDate()
    ) - JAPAN_OFFSET;

    const todayRecords = recentHistory.filter(item => item.time >= japanMidnight);
    const todayStart = todayRecords[0];

    const oneHourAgo = now - 60 * 60 * 1000;
    const hourlyRecord = recentHistory
      .filter(item => item.time <= oneHourAgo)
      .sort((a, b) => b.time - a.time)[0];

    return new Response(
      JSON.stringify({
        todayIncrease: todayStart
          ? Math.max(0, currentCount - todayStart.count)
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
        error: "履歴の保存中にエラーが発生しました",
        detail: error.message || String(error)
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
