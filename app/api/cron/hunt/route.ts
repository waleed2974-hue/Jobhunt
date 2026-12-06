import { cfg } from "@/lib/config";
import { bearerOk } from "@/lib/auth";
import { isPaused } from "@/lib/db";
import { runHunt } from "@/lib/telegram";
import { errMsg } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Daily hunt. Called by Vercel Cron with "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  if (!bearerOk(req.headers.get("authorization"), cfg.CRON_SECRET)) return new Response("Unauthorized", { status: 401 });
  if (await isPaused()) return Response.json({ skipped: "paused" });
  try {
    const r = await runHunt("cron");
    return Response.json({ runId: r.runId, shown: r.shown.length });
  } catch (e) {
    return Response.json({ error: errMsg(e) }, { status: 500 });
  }
}
