YouTube Live Counter（安全なAPIキー管理版）

1. このフォルダをNetlifyにデプロイします。
2. Netlifyのサイト管理画面で Site configuration（または Project configuration）> Environment variables を開きます。
3. 環境変数を追加します：
   Key: YOUTUBE_API_KEY
   Value: Google Cloudで作成したAPIキー
4. 保存後、サイトを再デプロイします。

重要：
- APIキーをindex.htmlに書かないでください。
- APIキーはNetlifyの環境変数にだけ保存してください。
- このフォルダはNetlify Functionsを使うため、index.htmlをダブルクリックしただけではカウンターは動きません。
- 対象動画IDは TfvYFX06Mes、目標は10,000,000回、更新間隔は60秒です。
Netlify deployment refresh
