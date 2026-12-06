import { cfg } from "@/lib/config";
import { bearerOk } from "@/lib/auth";
import { isPaused } from "@/lib/db";
import { checkInbox } from "@/lib/inbox";
import { say } from "@/lib/telegram";
import { errMsg } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Inbox watch. Called by Vercel Cron or the GitHub Actions schedule with "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  if (!bearerOk(req.headers.get("authorization"), cfg.CRON_SECRET)) return new Response("Unauthorized", { status: 401 });
  if (await isPaused()) return Response.json({ skipped: "paused" });
  try {
    return Response.json({ notified: await checkInbox(say) });
  } catch (e) {
    return Response.json({ error: errMsg(e) }, { status: 500 });
  }
}
