import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

// Routes that authenticate themselves with their own secret instead of the login cookie.
const SELF_AUTH = new Set(["/api/telegram", "/api/cron/hunt", "/api/cron/inbox"]);
const PUBLIC = new Set(["/login", "/api/login"]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (SELF_AUTH.has(pathname)) return NextResponse.next();

  // CSRF: state-changing requests must come from this site.
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.get("origin");
    if (!origin || origin !== req.nextUrl.origin) {
      return NextResponse.json({ error: "Bad origin" }, { status: 403 });
    }
  }
  if (PUBLIC.has(pathname)) return NextResponse.next();

  const ok = await verifySession(process.env.SESSION_SECRET?.trim(), req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
