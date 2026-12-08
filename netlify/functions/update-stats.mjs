
import { getStore } from "@netlify/blobs";

const VIDEO_ID = "TfvYFX06Mes";
const JAPAN_OFFSET = 9 * 60 * 60 * 1000;

export default async () => {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY is not configured");
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "statistics,snippet");
  url.searchParams.set("id", VIDEO_ID);
  url.searchParams.set("key", apiKey);

  const response = await fetch(url);
  const data = await response.json();

  if (!response.ok || !data.items?.length) {
    throw new Error(
      data.error?.message || "YouTube API request failed"
    );
  }

  const video = data.items[0];
  const currentCount = Number(video.statistics.viewCount);
  const now = Date.now();

  const store = getStore("youtube-view-history");

  const saved = await store.get(VIDEO_ID, { type: "json" });
  const history = saved && Array.isArray(saved.history)
    ? saved.history
    : [];

  history.push({ time: now, count: currentCount });

  const cutoff = now - 25 * 60 * 60 * 1000;
  const recentHistory = history.filter(
    item => item.time >= cutoff
  );

  await store.setJSON(VIDEO_ID, {
    history: recentHistory
  });

  await store.setJSON("latest", {
    viewCount: currentCount,
    title: video.snippet.title,
    updatedAt: now
  });
};

export const config = {
  schedule: "* * * * *"
};
