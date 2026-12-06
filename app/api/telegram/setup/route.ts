import { cfg } from "@/lib/config";
import { tg } from "@/lib/telegram";
import { bad, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Registers the webhook with Telegram (requires a logged-in session; see middleware).
export async function POST() {
  if (!cfg.TELEGRAM_BOT_TOKEN) return bad("TELEGRAM_BOT_TOKEN is not set");
  if (cfg.TELEGRAM_WEBHOOK_SECRET.length < 16) return bad("TELEGRAM_WEBHOOK_SECRET must be at least 16 characters");
  if (!cfg.APP_URL.startsWith("https://")) return bad("APP_URL must be your https:// Vercel URL");
  const r = await tg("setWebhook", {
    url: `${cfg.APP_URL}/api/telegram`,
    secret_token: cfg.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  if (!r?.ok) return bad(`Telegram: ${r?.description ?? "failed"}`, 502);
  await tg("setMyCommands", {
    commands: [
      { command: "hunt", description: "Search jobs now" },
      { command: "selected", description: "List selected jobs" },
      { command: "send", description: "Apply to selected jobs" },
      { command: "status", description: "Applications and usage" },
      { command: "prefs", description: "Show or edit preferences" },
      { command: "pause", description: "Pause daily hunt + inbox" },
      { command: "resume", description: "Resume" },
    ],
  });
  return ok({ message: "Webhook set. Telegram now talks to this deployment." });
}
