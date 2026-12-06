// Inbox watcher: pre-filter in code, classify 10 mails per LLM call, update applications, notify.
import { cfg } from "./config";
import { kvGet, kvSet, q, q1 } from "./db";
import { chatJson, LLMError } from "./llm";
import { fetchNew, type InMail } from "./mail";
import * as prompts from "./prompts";

const KW =
  /\b(interview\w*|application|applied|position|vacanc\w+|cv|resume|résumé|offer|assessment|shortlist\w*|regret|unfortunately|job alerts?|candidate|recruit\w*|hiring)\b/i;
const GENERIC = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com",
  "proton.me", "protonmail.com", "aol.com", "msn.com",
]);
const STATUS: Record<string, string> = {
  interview: "interview", rejection: "rejected", offer: "offer", assessment: "assessment", recruiter_reply: "replied",
};
const LABEL: Record<string, string> = {
  interview: "Interview", rejection: "Rejection", offer: "Offer", assessment: "Assessment", recruiter_reply: "Recruiter reply",
};

type App = { id: number; msg_id: string | null; to_email: string | null; company: string | null };

export function matchApp(m: Pick<InMail, "from_addr" | "refs">, apps: App[]): App | null {
  const dom = m.from_addr.split("@")[1] ?? "";
  for (const a of apps) if (a.msg_id && m.refs.includes(a.msg_id)) return a;
  for (const a of apps) {
    const to = (a.to_email || "").toLowerCase();
    if (to && (m.from_addr === to || (dom && !GENERIC.has(dom) && to.endsWith(`@${dom}`)))) return a;
  }
  return null;
}
export const isJobMail = (m: Pick<InMail, "subject" | "body">) => KW.test(`${m.subject} ${m.body}`);

export async function checkInbox(say: (t: string) => Promise<unknown>): Promise<number> {
  if (!cfg.EMAIL_ADDRESS || !cfg.GMAIL_APP_PASSWORD) return 0;
  const { mails, cursor } = await fetchNew(await kvGet("mail_cursor"));
  const apps = await q<App>(
    "select a.id, a.msg_id, a.to_email, j.company from applications a left join jobs j on j.id=a.job_id order by a.id desc",
  );
  const keep: { m: InMail; app: App | null }[] = [];
  for (const m of mails) {
    if (await q1("select 1 from mail_events where uid=$1", [m.uid])) continue;
    const app = matchApp(m, apps);
    if (m.from_addr !== cfg.EMAIL_ADDRESS.toLowerCase() && (app || isJobMail(m))) keep.push({ m, app });
  }

  let notified = 0;
  for (let b = 0; b < keep.length; b += 10) {
    const batch = keep.slice(b, b + 10);
    let items: Record<number, { type?: string; company?: string; summary?: string; action?: string; deadline?: string | null }> = {};
    try {
      const res = await chatJson<{ items?: unknown[] }>(
        prompts.CLASSIFY,
        { mails: batch.map(({ m }, i) => ({ i, from: m.from_addr, subject: m.subject.slice(0, 150), body: m.body })) },
        800,
        0.2,
      );
      for (const it of res.items ?? []) if (it && typeof it === "object" && "i" in it) items[Number((it as { i: unknown }).i)] = it as never;
    } catch (e) {
      if (!(e instanceof LLMError)) throw e;
      items = {}; // fall through: forward subjects unclassified
      for (const { m } of batch) {
        await say(`📩 Job mail: ${m.subject.slice(0, 120)} (${m.from_addr})`);
        await q("insert into mail_events(uid,from_addr,subject,type) values($1,$2,$3,'unclassified') on conflict do nothing", [
          m.uid, m.from_addr, m.subject.slice(0, 300),
        ]);
      }
      continue;
    }
    for (const [i, { m, app }] of batch.entries()) {
      const it = items[i] ?? {};
      const type = it.type || "other";
      const company = it.company || app?.company || m.from_addr;
      await q(
        `insert into mail_events(uid,from_addr,subject,type,company,summary,action,deadline,application_id)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
        [m.uid, m.from_addr, m.subject.slice(0, 300), type, company, it.summary ?? null, it.action ?? null, it.deadline ?? null, app?.id ?? null],
      );
      if (STATUS[type]) {
        if (app) await q("update applications set status=$1 where id=$2", [STATUS[type], app.id]);
        let text = `📩 ${LABEL[type]}: ${company}. ${it.summary || m.subject}`;
        if (it.action) text += `\n👉 ${it.action}`;
        if (it.deadline) text += `\n⏰ ${it.deadline}`;
        await say(text);
        notified++;
      }
    }
  }
  await kvSet("mail_cursor", cursor);
  return notified;
}
