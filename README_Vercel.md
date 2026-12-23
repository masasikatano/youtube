# Vercel デプロイ手順

個人利用の Hobby プラン向け手順。

## 本番

- https://youtube-rho-lemon.vercel.app/

## 前提

- このリポジトリが GitHub に push されていること
- YouTube Data API v3 の API キーを持っていること

## 手順

1. [Vercel](https://vercel.com) に GitHub アカウントでログインする
2. 「Add New」→「Project」→ このリポジトリ（`youtube`）を Import する
3. Framework は `Next.js` が自動選択されるのでそのままにする
4. 「Environment Variables」に以下を追加する
   - Key: `YOUTUBE_API_KEY` / Value: YouTube Data API v3 のキー
   - 任意: `BASIC_AUTH_USER` / `BASIC_AUTH_PASSWORD`（両方を設定した場合のみBasic認証が有効になる。未設定だとページもAPIも公開状態）
5. 「Deploy」を押す

## 注意

- API キーは `.env` ではなく Vercel の Environment Variables に登録すること（`.env` は git 管理外）
- 一覧取得は1日キャッシュ（`revalidate: 86400`）のため、quota 消費は1期間あたり最大で約1,414unit/日程度（search 3グループ×4ページ＋工場系2ページ分＋videos.list 詳細取得）。4期間すべて新規取得しても約5,656unitで、デフォルトquota（10,000unit/日）の範囲内
- YouTube API の quota は日本時間17時頃にリセットされる
- 開発モード（`npm run dev`）ではキャッシュが効かず、開くたびに quota を消費する
