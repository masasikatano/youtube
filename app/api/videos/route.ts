import { NextRequest, NextResponse } from "next/server";

// pages はグループごとの取得ページ数（1ページ50件）。
// 工場系は投稿量が多く一覧を占有しやすいため、他より少なく抑える。
const KEYWORD_GROUPS: { q: string; pages: number }[] = [
  { q: "restoration | restoring | woodworking", pages: 4 },
  { q: 'bushcraft | "stealth camping" | "off grid"', pages: 4 },
  { q: 'knife making | blacksmithing | forging | leathercraft | "leather working" | "shoe clean"', pages: 4 },
  { q: '"mass production process" | "manufacturing process" | "inside a factory" | "factory tour"', pages: 2 },
];

const PERIOD_DAYS = { today: 1, week: 7, month: 30, year: 365 } as const;
type Period = keyof typeof PERIOD_DAYS;

const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600" };
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function publishedAfterFor(period: Period): string {
  const d = PERIOD_DAYS[period];
  const JST = 9 * 3600 * 1000;
  const nowJst = new Date(Date.now() + JST);
  // JST 今日 00:00 の epoch（UTC 換算）
  const startOfTodayJst =
    Date.UTC(nowJst.getUTCFullYear(), nowJst.getUTCMonth(), nowJst.getUTCDate()) - JST;
  return new Date(startOfTodayJst - (d - 1) * 86400000).toISOString();
}

function parseDuration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0));
}

async function isShort(id: string): Promise<"short" | "normal" | "unknown"> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(`https://www.youtube.com/shorts/${encodeURIComponent(id)}`, {
        redirect: "manual",
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      if (r.status === 200) return "short";
      if ([301, 302, 303, 307, 308].includes(r.status)) {
        const loc = r.headers.get("location") ?? "";
        if (loc.includes("/watch")) return "normal";
        // consent 等の想定外リダイレクト → unknown（リトライへ）
        continue;
      }
      // 403 / 429 / その他 → unknown（リトライへ）
      continue;
    } catch {
      continue;
    }
  }
  return "unknown";
}

type SearchItem = {
  id: { videoId: string };
  snippet: {
    publishedAt: string;
    title: string;
    channelTitle: string;
    thumbnails?: {
      medium?: { url: string };
      high?: { url: string };
      default?: { url: string };
    };
    description: string;
  };
};

export async function GET(req: NextRequest) {
  const periodParam = new URL(req.url).searchParams.get("period") ?? "today";
  if (!(periodParam in PERIOD_DAYS)) {
    return NextResponse.json(
      { error: "invalid_period" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const period = periodParam as Period;

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    console.error("YOUTUBE_API_KEY is not set");
    return NextResponse.json(
      { error: "server_misconfigured" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
  const publishedAfter = publishedAfterFor(period);

  try {
    // キーワードグループを並列取得（期間×キーワード単位で1日キャッシュ）
    const lists = await Promise.all(
      KEYWORD_GROUPS.map(async ({ q, pages }) => {
        // pages×50件取得（search 100unit×pagesリクエスト）
        const items: SearchItem[] = [];
        let pageToken = "";
        for (let p = 0; p < pages; p++) {
          const url =
            `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=date` +
            `&maxResults=50&publishedAfter=${encodeURIComponent(publishedAfter)}` +
            `&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}` +
            (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
          const r = await fetch(url, { next: { revalidate: 86400 } });
          if (!r.ok) throw new Error(`search failed: ${r.status} ${await r.text()}`);
          const j = await r.json();
          items.push(...(j.items ?? []));
          if (!j.nextPageToken) break;
          pageToken = j.nextPageToken;
        }
        return items;
      })
    );

    // 重複排除
    const seen = new Map<string, { id: string; title: string; channel: string; publishedAt: string; thumb: string; desc: string; likeCount: number }>();
    for (const items of lists) {
      for (const it of items) {
        const id = it.id?.videoId;
        if (!id || seen.has(id)) continue;
        const thumbs = it.snippet.thumbnails;
        seen.set(id, {
          id,
          title: it.snippet.title,
          channel: it.snippet.channelTitle,
          publishedAt: it.snippet.publishedAt,
          thumb: thumbs?.medium?.url ?? thumbs?.high?.url ?? thumbs?.default?.url ?? "",
          desc: it.snippet.description ?? "",
          likeCount: 0,
        });
      }
    }
    const ids = [...seen.keys()];
    if (ids.length === 0) return NextResponse.json({ videos: [] }, { headers: CACHE_HEADERS });

    // 詳細取得してShorts除外（Shortsは最長3分のため、3分超は通常動画とみなす）
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
    const shortIds = new Set<string>();
    const durations = new Map<string, number>();
    for (const c of chunks) {
      const url =
        `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,statistics` +
        `&id=${encodeURIComponent(c.join(","))}&key=${encodeURIComponent(apiKey)}`;
      const r = await fetch(url, { next: { revalidate: 86400 } });
      if (!r.ok) throw new Error(`videos failed: ${r.status} ${await r.text()}`);
      const j = await r.json();
      for (const v of j.items ?? []) {
        const sec = parseDuration(v.contentDetails?.duration ?? "");
        durations.set(v.id, sec);
        if (sec <= 60) shortIds.add(v.id);
        const entry = seen.get(v.id);
        if (entry) entry.likeCount = Number(v.statistics?.likeCount ?? 0) || 0;
      }
    }
    // durations に無い動画（videos.list に含まれなかった）は除外
    let excludedUnknownDuration = 0;
    for (const id of ids) {
      if (!durations.has(id) && !shortIds.has(id)) {
        shortIds.add(id);
        excludedUnknownDuration++;
      }
    }
    const excludedLe60 = [...shortIds].length - excludedUnknownDuration;
    // 61〜190秒帯のみ /shorts/<id> で判定（リダイレクトを辿らず判定、unknown は除外）
    const targets = [...durations.entries()]
      .filter(([id, sec]) => sec > 60 && sec <= 190 && !shortIds.has(id))
      .map(([id]) => id);
    let excludedShort = 0;
    let excludedUnknown = 0;
    for (let i = 0; i < targets.length; i += 5) {
      const chunk = targets.slice(i, i + 5);
      const results = await Promise.all(chunk.map((id) => isShort(id)));
      results.forEach((res, idx) => {
        if (res === "short") {
          shortIds.add(chunk[idx]);
          excludedShort++;
        } else if (res === "unknown") {
          shortIds.add(chunk[idx]);
          excludedUnknown++;
        }
      });
    }
    const videos = [...seen.values()]
      .filter((v) => !shortIds.has(v.id) && !/#shorts/i.test(v.title + " " + v.desc))
      .sort((a, b) => b.likeCount - a.likeCount || +new Date(b.publishedAt) - +new Date(a.publishedAt));
    console.log(
      `period=${period} searched=${ids.length} excluded_le60=${excludedLe60} excluded_unknown_duration=${excludedUnknownDuration} excluded_short=${excludedShort} excluded_unknown=${excludedUnknown} final=${videos.length}`
    );
    return NextResponse.json({ videos }, { headers: CACHE_HEADERS });
  } catch (e) {
    // 上流エラーの詳細（quota状態等）はサーバーログにのみ残し、クライアントへは返さない
    console.error(`videos API failed (period=${period}):`, e);
    return NextResponse.json(
      { error: "upstream_error" },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
