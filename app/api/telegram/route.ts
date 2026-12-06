import { after } from "next/server";
import { cfg } from "@/lib/config";
import { safeEqual } from "@/lib/auth";
import { handleUpdate, say } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Telegram webhook. Authenticated by the secret token Telegram echoes in a header.
export async function POST(req: Request) {
  const secret = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (cfg.TELEGRAM_WEBHOOK_SECRET.length < 16 || !safeEqual(secret, cfg.TELEGRAM_WEBHOOK_SECRET))
    return new Response("Unauthorized", { status: 401 });
  const update = await req.json().catch(() => null);
  if (update) {
    // Reply 200 at once so Telegram doesn't retry; do the (possibly long) work afterwards.
    after(async () => {
      try {
        await handleUpdate(update);
      } catch (e) {
        console.error("telegram update failed", (e as Error).message);
        await say(`❌ Failed: ${(e as Error).message?.slice(0, 200)}`).catch(() => undefined);
      }
    });
  }
  return new Response("ok");
}
