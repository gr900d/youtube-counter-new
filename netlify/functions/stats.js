exports.handler = async function () {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, body: JSON.stringify({ error: "APIキーが設定されていません" }) };
  }
  const videoId = "TfvYFX06Mes";
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "statistics,snippet");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", apiKey);

  try {
    const response = await fetch(url);
    const data = await response.json();
    if (!response.ok) {
      return { statusCode: response.status, body: JSON.stringify({ error: data.error?.message || "YouTube APIエラー" }) };
    }
    if (!data.items || data.items.length === 0) {
      return { statusCode: 404, body: JSON.stringify({ error: "動画が見つかりません。公開状態や動画IDを確認してください。" }) };
    }
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      body: JSON.stringify({ viewCount: data.items[0].statistics.viewCount, title: data.items[0].snippet.title })
    };
  } catch (error) {
    return { statusCode: 500, body: JSON.stringify({ error: "通信エラーが発生しました" }) };
  }
};
