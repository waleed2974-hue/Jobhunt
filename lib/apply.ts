// Tailor resume + cover letter (1 LLM call, fact-checked) → email it, or prepare it for an apply link.
import { cfg } from "./config";
import { addUsage, getJob, getProfile, json, q, q1, setJobStatus, usage, type Cv } from "./db";
import { BudgetExceeded, chatJson, minify, RateLimited } from "./llm";
import * as prompts from "./prompts";
import { renderResume, type Tailored } from "./resume";
import { sendMail } from "./mail";
import { textToHtml } from "./text";

const NUM_RE = /\d+(?:[.,]\d+)*/g;

/** Error string, or null if the tailored output only uses facts from the CV. */
export function validate(cv: Cv, t: unknown, jobText: string): string | null {
  if (!t || typeof t !== "object") return "output is not an object";
  const o = t as Tailored;
  if (!Array.isArray(o.roles)) return "roles missing";
  const idxs = o.roles.map((r) => Number(r?.idx)).sort((a, b) => a - b);
  if (idxs.some((x) => !Number.isInteger(x))) return "bad role idx";
  if (idxs.join(",") !== cv.roles.map((_, i) => i).join(",")) return `role count ${idxs.length} != ${cv.roles.length}`;
  if (!o.roles.every((r) => Array.isArray(r.bullets) && r.bullets.every((b) => typeof b === "string")))
    return "bullets must be a list of strings";
  if (!(o.cover_letter || "").trim()) return "cover letter missing";
  if (o.skills && !o.skills.every((s) => typeof s === "string")) return "skills must be strings";
  const src = minify(cv).toLowerCase();
  const resumeText = [o.summary ?? "", o.target_title ?? "", ...o.roles.flatMap((r) => r.bullets)].join(" ");
  for (const n of resumeText.match(NUM_RE) ?? []) if (!src.includes(n.replace(/[.,]+$/, ""))) return `number '${n}' not in CV`;
  for (const n of o.cover_letter.match(NUM_RE) ?? [])
    if (!src.includes(n.replace(/[.,]+$/, "")) && !jobText.includes(n)) return `number '${n}' in cover letter not in CV`;
  return null;
}

export type ApplyResult = { ok: boolean; message: string; applicationId?: number; resume?: { buffer: Buffer; filename: string } };

export async function applyToJob(jobId: number): Promise<ApplyResult> {
  const prof = await getProfile();
  if (!prof) return { ok: false, message: "Upload your CV first." };
  const j = await getJob(jobId);
  if (!j) return { ok: false, message: `Job #${jobId} not found.` };
  if (["sent", "applied"].includes(j.status)) return { ok: false, message: `#${j.id} is already ${j.status}.` };

  if (j.email) {
    if ((await usage()).sends >= cfg.MAX_SENDS_PER_DAY)
      return { ok: false, message: `Daily send limit (${cfg.MAX_SENDS_PER_DAY}) reached.` };
    const dup = await q1("select 1 from applications where job_id=$1 and lower(to_email)=lower($2)", [j.id, j.email]);
    if (dup) {
      await setJobStatus(j.id, "sent");
      return { ok: false, message: `#${j.id} was already sent to ${j.email}.` };
    }
  }

  const jobText = (j.description || "").slice(0, 4000);
  const payload = { cv: prof.cv, job: { title: j.title, company: j.company, location: j.location, text: jobText } };
  let t: Tailored | null = null;
  let err: string | null = null;
  for (let i = 0; i < 2; i++) {
    const out = await chatJson<Tailored>(prompts.TAILOR, payload, 2000, 0.3);
    err = validate(prof.cv, out, jobText);
    if (!err) {
      t = out;
      break;
    }
  }
  if (!t) {
    await setJobStatus(j.id, "failed");
    return { ok: false, message: `#${j.id}: tailored resume failed the fact check (${err}).` };
  }

  const resume = await renderResume(prof.cv, t, t.target_title || j.title);
  const subject = (t.email_subject || `Application: ${j.title}`).trim().slice(0, 150);
  const letter = t.cover_letter.trim();
  const b64 = resume.buffer.toString("base64");

  if (j.email) {
    const msgId = await sendMail({
      to: j.email,
      subject,
      text: letter,
      html: textToHtml(letter),
      attachments: [{ filename: resume.filename, content: resume.buffer }],
      fromName: prof.cv.name,
    });
    const row = await q1<{ id: number }>(
      `insert into applications(job_id,method,to_email,subject,cover_letter,resume_name,resume_b64,kw_missing,msg_id,status)
       values($1,'email',$2,$3,$4,$5,$6,$7::jsonb,$8,'sent') returning id`,
      [j.id, j.email, subject, letter, resume.filename, b64, json(t.kw_missing ?? []), msgId],
    );
    await setJobStatus(j.id, "sent");
    await addUsage("sends");
    return { ok: true, message: `✅ Sent to ${j.email}: ${j.title} @ ${j.company ?? "?"}`, applicationId: row!.id, resume };
  }

  const row = await q1<{ id: number }>(
    `insert into applications(job_id,method,subject,cover_letter,resume_name,resume_b64,kw_missing,status)
     values($1,'link',$2,$3,$4,$5,$6::jsonb,'ready') returning id`,
    [j.id, subject, letter, resume.filename, b64, json(t.kw_missing ?? [])],
  );
  await setJobStatus(j.id, "ready");
  return {
    ok: true,
    message: `📝 Resume + cover letter ready for ${j.title} @ ${j.company ?? "?"}. Apply via the link, then mark it applied.`,
    applicationId: row!.id,
    resume,
  };
}

export const isFatal = (e: unknown) => e instanceof BudgetExceeded || e instanceof RateLimited;

/** For bulk runs: all selected jobs, stops on budget/rate-limit. */
export async function applySelected(ids: number[] | null, onResult: (r: ApplyResult) => Promise<void>) {
  const jobs = ids?.length
    ? await q<{ id: number }>("select id from jobs where id = any($1::int[]) and status in ('new','shown','selected','failed')", [ids])
    : await q<{ id: number }>("select id from jobs where status='selected' order by score desc nulls last");
  if (!jobs.length) {
    await onResult({ ok: false, message: "Nothing to send. Select jobs first." });
    return;
  }
  for (const { id } of jobs) {
    try {
      await onResult(await applyToJob(id));
    } catch (e) {
      await onResult({ ok: false, message: `❌ Failed #${id}: ${(e as Error).message?.slice(0, 200)}` });
      if (isFatal(e)) break;
    }
  }
}
