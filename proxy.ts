import { NextRequest, NextResponse } from "next/server";

// 任意のBasic認証。BASIC_AUTH_USER と BASIC_AUTH_PASSWORD の両方を
// 環境変数に設定した場合のみ有効になる。未設定の場合は従来どおり
// 認証なしで公開される（個人利用の前提は spec.md 参照）。
// 有効化すると、第三者が /api/videos を叩いて YouTube API の
// quota を消費する経路も塞げる。

async function digest(value: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return new Uint8Array(buf);
}

async function safeEqual(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da[i] ^ db[i];
  return diff === 0;
}

export async function proxy(req: NextRequest) {
  const user = process.env.BASIC_AUTH_USER;
  const password = process.env.BASIC_AUTH_PASSWORD;
  if (!user || !password) return NextResponse.next();

  const header = req.headers.get("authorization") ?? "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    let decoded = "";
    try {
      decoded = atob(encoded);
    } catch {
      decoded = "";
    }
    const sep = decoded.indexOf(":");
    if (sep >= 0) {
      const givenUser = decoded.slice(0, sep);
      const givenPassword = decoded.slice(sep + 1);
      const [userOk, passwordOk] = await Promise.all([
        safeEqual(givenUser, user),
        safeEqual(givenPassword, password),
      ]);
      if (userOk && passwordOk) return NextResponse.next();
    }
  }

  return new NextResponse("Authentication required", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="YouTube", charset="UTF-8"',
      "Cache-Control": "no-store",
    },
  });
}

export const config = {
  matcher: "/((?!_next/static|_next/image|favicon.ico).*)",
};
