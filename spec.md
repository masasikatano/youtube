# YouTube 一覧ページ spec（実装済み）

## 目的
- `restoration` / `bushcraft` / `knife making` と工場プロセス系を中心とする検索結果一覧を Vercel Hobby で表示する個人用ページ。
- おすすめフィードに入らず、決めたジャンルと期間だけを見るための入口の固定が目的。

## リポジトリ・キー
- リポジトリ: https://github.com/masasikatano/youtube
- APIキー: `YOUTUBE_API_KEY` を Vercel Environment Variables に登録する（ローカルでは `.env.local`、雛形は `.env.example`）。キーはサーバー側でのみ使用し、ブラウザには露出しない。

## 仕様（実装済み）
1. **検索範囲**: 次の4キーワードグループの結果を混ぜて1一覧に表示する。取得量はグループごとに指定し、工場系は投稿量が多く一覧を占有しやすいため他より少なく抑える。
   - `restoration | restoring | woodworking`（最大4ページ×50件＝200件）
   - `bushcraft | "stealth camping" | "off grid"`（最大200件）
   - `knife making | blacksmithing | forging | leathercraft | "leather working" | "shoe clean"`（最大200件）
   - `"mass production process" | "manufacturing process" | "inside a factory" | "factory tour"`（工場プロセス系。最大2ページ×50件＝100件。フレーズ単位で絞り、AI生成工場動画の混入を抑える）
2. **並び順**: like数の降順（同数は新しい順）。検索自体は新しい順で候補を集め、`videos.list` の `statistics.likeCount` で並べ替える。期間内の全動画ではなく、取得した候補の中での順位である。重複動画は排除する。
3. **期間フィルタ**: デフォルト「今日」。「今日／今週／今月／今年」を選択可。期間の境界はJSTの0時を基準にし、`search.list` の `publishedAfter` で絞る（切替ごとに再取得＋別キャッシュ）。不正な期間パラメータは400で拒否する。
4. **キャッシュ**: 1日キャッシュ。Vercel の fetch cache `revalidate: 86400`（期間×キーワード単位）に加え、レスポンスにも `s-maxage=86400` を付ける。cron事前キャッシュなし。追加料金なし。エラー応答はキャッシュしない。
5. **再生**: 埋め込み再生。タップで同一画面に YouTube 埋め込み＋全画面＋2xボタン付き。iPad第6世代 Safari の制限（JS強制2倍速・自動全画面不可）に配慮し、ワンタップで全画面＆速度切替できるUIにする。
6. **除外・絞込**: Shorts除外。判定は3段構えで、(a) 60秒以下は除外、(b) 61〜190秒帯は `/shorts/<id>` へのリダイレクト有無で判定し、判定不能（unknown）も除外、(c) タイトル・説明文に `#shorts` を含むものは除外する。190秒超は通常動画とみなす。副作用として、61〜190秒の通常動画が判定不能時に落ちることがある。
7. **認証**: 使用者は本人のみ。デフォルトでは閲覧制限なし。`BASIC_AUTH_USER` と `BASIC_AUTH_PASSWORD` の両方を環境変数に設定した場合のみ、サイト全体（`/api/videos` を含む）にBasic認証が掛かる。第三者によるquota消費を塞ぎたい場合は設定する。
8. **エラー処理**: 上流APIのエラー詳細はサーバーログにのみ残し、クライアントには汎用エラーを返す。

## API見積もり
- 1期間あたり最大で、search 100unit ×（3グループ×4ページ ＋ 工場系2ページ）＝ 1,400unit ＋ videos.list 詳細取得（最大700件を50件ずつ、1unit×14リクエスト ＝ 14unit）で、約1,414unit。
- 4期間すべてを同日に新規取得しても約5,656unitで、デフォルトquota（10,000unit/日）の範囲内。1日キャッシュのため、通常は期間ごとに1日1回程度の消費になる。
- 開発モード（`npm run dev`）ではキャッシュが効かず、開くたびに上記を消費する。

## 状態
- 実装・デプロイ済み。本番URLとデプロイ手順は [README_Vercel.md](README_Vercel.md) を参照。
- ライセンスは未設定（個人利用前提）。付与するかどうかは所有者の判断による。
