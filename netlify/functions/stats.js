
exports.handler = async function () {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "APIキーが設定されていません" })
    };
  }

  // 公開後に動画URLと目標回数を設定
  const videoUrl = process.env.YOUTUBE_VIDEO_URL || "https://www.youtube.com/watch?v=TfvYFX06Mes";
  const goal = Number(process.env.VIEW_TARGET || 10000000);

  let videoId;

  try {
    const parsedUrl = new URL(videoUrl);
    if (parsedUrl.hostname === "youtu.be") {
      videoId = parsedUrl.pathname.slice(1);
    } else {
      videoId = parsedUrl.searchParams.get("v");
    }
  } catch {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "動画URLが正しくありません" })
    };
  }

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "動画IDが正しくありません" })
    };
  }

  if (!Number.isSafeInteger(goal) || goal <= 0) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "目標回数が正しくありません" })
    };
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "statistics,snippet");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", apiKey);

  try {
    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      return {
        statusCode: response.status,
        body: JSON.stringify({ error: data.error?.message || "YouTube APIエラー" })
      };
    }

    if (!data.items || data.items.length === 0) {
      return {
        statusCode: 404,
        body: JSON.stringify({ error: "動画が見つかりません" })
      };
    }

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      },
      body: JSON.stringify({
        viewCount: data.items[0].statistics.viewCount,
        title: data.items[0].snippet.title,
        goal
      })
    };
  } catch {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "通信エラーが発生しました" })
    };
  }
};
