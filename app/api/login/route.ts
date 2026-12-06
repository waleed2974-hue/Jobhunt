import { NextResponse } from "next/server";
import { cfg } from "@/lib/config";
import { makeSession, safeEqual, SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { bad, clientIp } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW = "15 minutes";
const PER_IP = 5;
const GLOBAL = 30;

export async function POST(req: Request) {
  if (cfg.ADMIN_PASSWORD.length < 12 || cfg.SESSION_SECRET.length < 32)
    return bad("Server login is not configured (ADMIN_PASSWORD ≥ 12 chars, SESSION_SECRET ≥ 32 chars).", 500);
  const ip = clientIp(req);
  const counts = await q1<{ ip_n: number; all_n: number }>(
    `select count(*) filter (where ip=$1)::int ip_n, count(*)::int all_n from login_attempts where at > now() - interval '${WINDOW}'`,
    [ip],
  );
  if ((counts?.ip_n ?? 0) >= PER_IP || (counts?.all_n ?? 0) >= GLOBAL)
    return bad("Too many attempts. Try again in 15 minutes.", 429);

  const body = await req.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  if (!safeEqual(password, cfg.ADMIN_PASSWORD)) {
    await q("insert into login_attempts(ip) values($1)", [ip]);
    await q(`delete from login_attempts where at < now() - interval '1 day'`);
    return bad("Wrong password.", 401);
  }
  await q("delete from login_attempts where ip=$1", [ip]);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await makeSession(cfg.SESSION_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return res;
}
