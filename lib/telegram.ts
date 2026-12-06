// Telegram Bot API over HTTPS (webhook mode). Only OWNER_CHAT_ID is ever answered.
import { cfg } from "./config";
import { getJob, getProfile, isPaused, kvSet, q, q1, savePrefs, setJobStatus, usage, type Job, type Prefs } from "./db";
import { chatJson } from "./llm";
import * as prompts from "./prompts";
import { ingest, summary } from "./cv";
import { hunt } from "./hunter";
import { applySelected } from "./apply";

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function tg(method: string, body: Record<string, unknown> | FormData): Promise<any> {
  if (!cfg.TELEGRAM_BOT_TOKEN) return null;
  const isForm = body instanceof FormData;
  const r = await fetch(`https://api.telegram.org/bot${cfg.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json().catch(() => ({}));
  if (!data.ok) console.warn(`telegram ${method} failed: ${data.description ?? r.status}`);
  return data;
}

export const telegramOn = () => !!cfg.TELEGRAM_BOT_TOKEN && !!cfg.OWNER_CHAT_ID;

export async function say(text: string, extra: Record<string, unknown> = {}) {
  if (!telegramOn()) return;
  return tg("sendMessage", { chat_id: cfg.OWNER_CHAT_ID, text: text.slice(0, 4000), disable_web_page_preview: true, ...extra });
}

export async function sendDoc(buffer: Buffer, filename: string, caption: string) {
  if (!telegramOn()) return;
  const fd = new FormData();
  fd.set("chat_id", cfg.OWNER_CHAT_ID);
  fd.set("caption", caption.slice(0, 1000));
  fd.set("document", new Blob([new Uint8Array(buffer)]), filename);
  return tg("sendDocument", fd);
}

export function cardText(j: Job): string {
  const loc = j.location ? ` (${j.location})` : "";
  const via = j.apply_links?.length ? `🔗 ${j.apply_links.slice(0, 3).map((a) => a.title).join(" · ")}` : "";
  const line3 = [j.email ? `📧 ${j.email}` : via, j.posted ? `Posted ${j.posted}` : ""].filter(Boolean).join(" · ");
  const tail = ({ selected: "\n✅ Selected", skipped: "\n❌ Skipped" } as Record<string, string>)[j.status] ?? "";
  return `#${j.id} · ${j.title}: ${j.company || "?"}${loc}\nMatch ${j.score}/100: ${j.reason ?? ""}\n${line3}${tail}`;
}

export function cardKb(j: Job) {
  const row: any[] = [];
  if (j.status !== "selected") row.push({ text: "✅ Select", callback_data: `sel:${j.id}` });
  if (j.status !== "skipped") row.push({ text: "❌ Skip", callback_data: `skip:${j.id}` });
  const link = j.apply_links?.[0]?.link;
  if (link?.startsWith("https://")) row.push({ text: "🔗 Apply", url: link });
  return { inline_keyboard: [row] };
}

export async function sendCard(j: Job) {
  const r = await say(cardText(j), { reply_markup: cardKb(j) });
  if (r && !r.ok) await say(cardText(j), { reply_markup: { inline_keyboard: [cardKb(j).inline_keyboard[0].filter((b: any) => !b.url)] } });
}

const dash = () => (cfg.APP_URL ? `\nDashboard: ${cfg.APP_URL}` : "");
const HELP = () =>
  "🤖 JobBot\n• Send your CV (PDF/DOCX) to start\n/prefs: show · /prefs <changes> to edit\n/hunt: search jobs now\n" +
  "/selected: selected jobs\nsend or /send: apply to selected · send 3: only #3\n/status: applications + usage\n" +
  "/pause · /resume: daily hunt and inbox watch" + dash();

const prefsText = (p: Prefs) =>
  `🎯 Roles: ${p.roles?.join(", ") || "-"}\n📍 Locations: ${p.locations?.join(", ") || "-"}\n` +
  `➕ Keywords: ${p.keywords?.join(", ") || "-"}\n➖ Exclude: ${p.exclude?.join(", ") || "-"}\n💰 Min salary: ${p.min_salary ?? "-"}`;

export async function runHunt(trigger: "cron" | "manual" | "telegram") {
  const r = await hunt(trigger);
  for (const j of r.shown) await sendCard(j);
  await say(r.shown.length ? `${r.message} Tap ✅ Select, then type send.` : r.message);
  return r;
}

export async function runSend(ids: number[] | null) {
  await say("✉️ Working on your applications…");
  await applySelected(ids, async (r) => {
    if (r.resume && r.applicationId) {
      const app = await q1<{ kw_missing: string[] }>("select kw_missing from applications where id=$1", [r.applicationId]);
      await sendDoc(r.resume.buffer, r.resume.filename, `${r.message}\nMissing keywords: ${(app?.kw_missing ?? []).slice(0, 12).join(", ") || "none"}`);
    } else await say(r.ok ? r.message : r.message.startsWith("❌") ? r.message : `❌ ${r.message}`);
  });
}

/** Handle one webhook update. Runs after the HTTP 200 has been returned (see route). */
export async function handleUpdate(u: any): Promise<void> {
  const msg = u.message;
  const cb = u.callback_query;
  const chatId = String(msg?.chat?.id ?? cb?.message?.chat?.id ?? "");
  if (!chatId) return;
  if (chatId !== cfg.OWNER_CHAT_ID) {
    if (msg?.text?.startsWith("/start")) console.log(`/start from chat_id=${chatId} (set OWNER_CHAT_ID to this)`);
    return; // ignore everyone else
  }

  if (cb) {
    const [action, id] = String(cb.data || "").split(":");
    const j = /^\d+$/.test(id ?? "") ? await getJob(Number(id)) : null;
    if (!j || ["sent", "applied"].includes(j.status)) {
      await tg("answerCallbackQuery", { callback_query_id: cb.id, text: j ? "Already applied." : "Unknown job." });
      return;
    }
    j.status = action === "sel" ? "selected" : "skipped";
    await setJobStatus(j.id, j.status);
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: action === "sel" ? "Selected" : "Skipped" });
    await tg("editMessageText", {
      chat_id: chatId, message_id: cb.message.message_id, text: cardText(j), reply_markup: cardKb(j), disable_web_page_preview: true,
    });
    return;
  }

  if (msg?.document) {
    const name: string = msg.document.file_name || "";
    if (!/\.(pdf|docx)$/i.test(name)) return void (await say("Please send your CV as PDF or DOCX."));
    if (msg.document.file_size > 10_000_000) return void (await say("File too large (max 10 MB)."));
    await say("📄 Reading your CV…");
    const f = await tg("getFile", { file_id: msg.document.file_id });
    const r = await fetch(`https://api.telegram.org/file/bot${cfg.TELEGRAM_BOT_TOKEN}/${f.result.file_path}`);
    const [cv, err] = await ingest(Buffer.from(await r.arrayBuffer()), name);
    await say(err ?? `${summary(cv!, (await getProfile())!.prefs)}\n\nEdit with /prefs, or run /hunt now.`);
    return;
  }

  const text: string = (msg?.text || "").trim();
  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, "");
  const arg = text.slice(text.split(/\s+/)[0].length).trim();

  if (cmd === "/start" || cmd === "/help") return void (await say(HELP()));
  if (cmd === "/hunt") {
    await say("🔎 Hunting for jobs…");
    await runHunt("telegram");
    return;
  }
  if (cmd === "/send" || /^send\b[\s\d,#]*$/i.test(text)) {
    const ids = (text.match(/\d+/g) ?? []).map(Number);
    await runSend(ids.length ? ids : null);
    return;
  }
  if (cmd === "/selected") {
    const rows = await q<Job>("select * from jobs where status='selected' order by score desc nulls last");
    await say(rows.length ? "✅ Selected:\n" + rows.map((r) => `#${r.id} · ${r.title}: ${r.company || "?"} · ${r.email || "apply link"} · ${r.score}`).join("\n") + "\n\nType send to apply." : "No jobs selected.");
    return;
  }
  if (cmd === "/prefs") {
    const prof = await getProfile();
    if (!prof) return void (await say("Send your CV first."));
    if (!arg) return void (await say(prefsText(prof.prefs) + "\n\nEdit in plain words, e.g. /prefs add Abu Dhabi, exclude intern"));
    const n = await chatJson<Partial<Prefs>>(prompts.PREFS, { prefs: prof.prefs, instruction: arg.slice(0, 500) }, 500, 0.2);
    const list = (v: unknown, d: string[]) => (Array.isArray(v) ? v.map(String).slice(0, 20) : d);
    const p: Prefs = {
      roles: list(n.roles, prof.prefs.roles), locations: list(n.locations, prof.prefs.locations),
      keywords: list(n.keywords, prof.prefs.keywords), exclude: list(n.exclude, prof.prefs.exclude),
      min_salary: typeof n.min_salary === "number" ? n.min_salary : null,
    };
    await savePrefs(p);
    await say("✅ Preferences updated\n" + prefsText(p));
    return;
  }
  if (cmd === "/status") {
    const rows = await q<{ status: string; n: number }>("select status, count(*)::int n from applications group by status order by 2 desc");
    const u = await usage();
    const sel = (await q1<{ n: number }>("select count(*)::int n from jobs where status='selected'"))!.n;
    await say(
      (rows.map((r) => `${r.status.toUpperCase()}: ${r.n}`).join("\n") || "No applications yet.") +
        `\n\nSelected (not sent): ${sel}\nToday: ${u.llm_tokens.toLocaleString()} tokens · ${u.searches} searches · ${u.sends}/${cfg.MAX_SENDS_PER_DAY} sends` +
        ((await isPaused()) ? "\n⏸ Paused" : "") + dash(),
    );
    return;
  }
  if (cmd === "/pause") return void (await kvSet("paused", "1"), await say("⏸ Paused daily hunt and inbox watch. /resume to restart."));
  if (cmd === "/resume") return void (await kvSet("paused", "0"), await say("▶️ Resumed."));
  await say(HELP());
}
