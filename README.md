# YouTube 一覧ページ

決めたジャンルの新着動画だけを、Shortsを除いて一覧表示する個人用ページ。
YouTubeのおすすめフィードに入らず、検索キーワードと期間で入口を固定するために作られている。

- 検索キーワード（4グループ）:
  - `restoration | restoring | woodworking`
  - `bushcraft | "stealth camping" | "off grid"`
  - `knife making | blacksmithing | forging | leathercraft | "leather working" | "shoe clean"`
  - `"mass production process" | "manufacturing process" | "inside a factory" | "factory tour"`（工場プロセス系。投稿量が多いため取得は他グループの半分に抑える）
- 期間フィルタ: 「今日／今週／今月／今年」（デフォルトは「今日」）。like数の降順に表示し、重複動画は排除する
- Shorts除外: 60秒以下、61〜190秒帯は `/shorts/<id>` のリダイレクト判定、`#shorts` 表記の3段構え
- 再生: 同一画面の埋め込みプレイヤーで、全画面ボタンと2倍速ボタンを付ける（iPad Safariの制限への配慮）
- キャッシュ: 検索・詳細取得とも1日キャッシュ（`revalidate: 86400`）

仕様の詳細は [spec.md](spec.md)、Vercelへのデプロイ手順は [README_Vercel.md](README_Vercel.md) を参照。

## ローカル開発

```bash
npm install
cp .env.example .env.local   # YOUTUBE_API_KEY を記入する
npm run dev
```

<http://localhost:3000> を開く。開発モードではキャッシュが効かず、開くたびに
YouTube APIのquotaを消費する点に注意（1期間あたり最大で約1,414 unit。
内訳は [spec.md](spec.md) のAPI見積もりを参照）。

## 環境変数

| 変数 | 必須 | 用途 |
|---|---|---|
| `YOUTUBE_API_KEY` | 必須 | YouTube Data API v3 のキー。サーバー側でのみ使用し、ブラウザには露出しない |
| `BASIC_AUTH_USER` / `BASIC_AUTH_PASSWORD` | 任意 | 両方を設定した場合のみ、サイト全体にBasic認証が掛かる |

認証を設定しない場合、ページも `/api/videos` も公開状態になる。
第三者がAPIエンドポイントを叩いてquotaを消費する経路を塞ぎたい場合は、
Basic認証の環境変数を設定すること。

## ライセンス

ライセンスは未設定。個人利用を前提としており、再配布・改変の許諾は明示されていない。
