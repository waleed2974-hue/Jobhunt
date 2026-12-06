// Offline self-test: in-memory Postgres (PGlite) + mocked SerpApi/Groq/Telegram. Run: npm test
import { readFileSync } from "node:fs";

Object.assign(process.env, {
  DATABASE_URL: "pglite:",
  SESSION_SECRET: "x".repeat(40),
  CRON_SECRET: "c".repeat(20),
  GROQ_API_KEY: "test",
  SERPAPI_KEY: "test",
  TAVILY_API_KEY: "",
  TELEGRAM_BOT_TOKEN: "",
  MIN_SCORE: "65",
  MAX_POST_AGE_DAYS: "30",
});

let pass = 0;
let fail = 0;
const check = (c: unknown, m: string) => {
  if (c) pass++;
  else fail++;
  console.log(`${c ? "PASS" : "FAIL"} ${m}`);
};

const CV = {
  name: "Jane Q Doe",
  contact: { email: "jane@x.com", phone: "+971 50 000 0000", location: "Dubai" },
  headline: "UI/UX Designer",
  summary: "6 years designing SaaS products.",
  skills: ["Figma", "User research", "Prototyping"],
  roles: [
    { title: "Senior UX Designer", company: "Acme LLC", location: "Dubai", start: "2021-02", end: "Present", bullets: ["Raised conversion 25% via redesign", "Led 4 designers"] },
    { title: "UI Designer", company: "Beta FZ", location: "Dubai", start: "2018-06", end: "2021-01", bullets: ["Shipped 30 screens"] },
  ],
  education: ["BFA Design, AUD, 2018"],
  certs: [],
  target_roles: ["UI/UX Designer"],
  years_exp: 6,
};

const serp = {
  jobs_results: [
    { title: "UI/UX Designer", company_name: "Gamma Tech", location: "Dubai", description: "Figma, research. Send CV to hr@gammatech.ae", detected_extensions: { posted_at: "3 days ago" }, apply_options: [{ title: "LinkedIn", link: "https://www.linkedin.com/jobs/view/1" }, { title: "Indeed", link: "https://ae.indeed.com/viewjob?jk=1" }] },
    { title: "Product Designer", company_name: "Delta", location: "Dubai", description: "Design systems in Figma.", detected_extensions: { posted_at: "1 day ago" }, apply_options: [{ title: "Naukrigulf", link: "https://www.naukrigulf.com/job/123456" }] },
    { title: "Old Designer Role", company_name: "Old Co", location: "Dubai", description: "Old.", detected_extensions: { posted_at: "3 months ago" }, apply_options: [{ title: "Bayt", link: "https://www.bayt.com/en/job/999999" }] },
    { title: "Design Intern", company_name: "Epsilon", location: "Dubai", description: "Unpaid intern.", detected_extensions: { posted_at: "2 days ago" }, apply_options: [{ title: "Site", link: "https://epsilon.ae/jobs/77777" }] },
  ],
};

async function unzipEntry(zip: Buffer, name: string): Promise<string> {
  const { inflateRawSync } = await import("node:zlib");
  for (let i = 0; i < zip.length - 30; i++) {
    if (zip.readUInt32LE(i) !== 0x04034b50) continue;
    const method = zip.readUInt16LE(i + 8);
    const size = zip.readUInt32LE(i + 18);
    const nlen = zip.readUInt16LE(i + 26);
    const xlen = zip.readUInt16LE(i + 28);
    if (zip.toString("utf8", i + 30, i + 30 + nlen) !== name) continue;
    const data = zip.subarray(i + 30 + nlen + xlen, i + 30 + nlen + xlen + size);
    return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
  }
  return "";
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://serpapi.com/")) return Response.json(serp);
  if (url.startsWith("https://api.groq.com/")) {
    const body = JSON.parse(String(init?.body));
    const sys: string = body.messages[0].content;
    const user = JSON.parse(body.messages[1].content);
    let content: unknown;
    if (sys.startsWith("Screen")) content = { items: user.jobs.map((j: { i: number }) => ({ i: j.i, is_job: true, score: 90 - j.i * 10, reason: "good fit" })) };
    else if (sys.startsWith("Tailor"))
      content = {
        target_title: "UI/UX Designer", summary: "Designer with 6 years in SaaS.", skills: ["Figma"],
        roles: [{ idx: 0, bullets: ["Raised conversion 25% via redesign"] }, { idx: 1, bullets: ["Shipped 30 screens"] }],
        cover_letter: "Dear team,\n\nI would like to apply.\n\nJane Q Doe", email_subject: "UI/UX Designer application", kw_missing: ["Sketch"],
      };
    else content = {};
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { total_tokens: 500 } });
  }
  throw new Error(`unexpected fetch ${url}`);
}) as typeof fetch;

async function main() {
  const db = await import("../lib/db");
  const schema = readFileSync(new URL("../schema.sql", import.meta.url), "utf8").split(/;\s*$/m).map((s) => s.replace(/^\s*--.*$/gm, "").trim()).filter(Boolean);
  for (const s of schema) await db.q(s);
  check(true, `schema applied (${schema.length} statements)`);

  // auth
  const auth = await import("../lib/auth");
  const tok = await auth.makeSession(process.env.SESSION_SECRET!);
  check(await auth.verifySession(process.env.SESSION_SECRET, tok), "session verifies");
  check(!(await auth.verifySession(process.env.SESSION_SECRET, tok.slice(0, -2) + "xx")), "tampered session rejected");
  check(!(await auth.verifySession("short", tok)), "weak secret fails closed");
  check(!(await auth.verifySession(process.env.SESSION_SECRET, `${Date.now() - 1000}.abc`)), "expired session rejected");
  check(auth.bearerOk(`Bearer ${"c".repeat(20)}`, "c".repeat(20)) && !auth.bearerOk("Bearer nope", "c".repeat(20)), "cron bearer check");

  // text
  const text = await import("../lib/text");
  check(JSON.stringify(text.extractEmails("mail hr [at] acme [dot] ae, noreply@acme.ae, support@bayt.com")) === '["hr@acme.ae"]', "extractEmails");
  check(text.staleReason("3 months ago", "") !== null && text.staleReason("2 days ago", "") === null, "staleReason by age");
  check(text.staleReason(null, "This job has expired.") === "expired", "staleReason expired");

  // hunt
  await db.saveProfile("cv text", CV as never, { roles: ["UI/UX Designer"], locations: ["Dubai"], keywords: [], exclude: ["intern"], min_salary: null });
  const { hunt } = await import("../lib/hunter");
  const r = await hunt("manual");
  const jobs = await db.q("select title, status, score, reason, email from jobs order by id");
  console.log(jobs.map((j) => `  ${j.status.padEnd(8)} ${String(j.score).padEnd(4)} ${j.title} (${j.reason})`).join("\n"));
  check(r.shown.length === 2, `hunt shows 2 matches (${r.message})`);
  check(jobs.find((j) => j.title === "Old Designer Role")?.status === "skipped", "old post skipped");
  check(jobs.find((j) => j.title === "Design Intern")?.reason?.includes("excluded"), "exclude word applied");
  check(jobs.find((j) => j.title === "UI/UX Designer")?.email === "hr@gammatech.ae", "email from description");
  const s = await db.q("select * from searches");
  check(s.length === 1 && s[0].results === 4 && s[0].new_jobs === 4, "search logged with counts");
  const r2 = await hunt("manual");
  check(r2.shown.length === 0, "no repeats on second hunt");

  // apply: link job → resume prepared, nothing emailed
  const { applyToJob, validate } = await import("../lib/apply");
  const linkJob = (await db.q1("select id from jobs where title='Product Designer'"))!;
  const a = await applyToJob(linkJob.id);
  check(a.ok && !!a.resume && a.resume.filename === "Jane_Doe_Resume_UI_UX_Designer.docx", `link job prepared (${a.message})`);
  const app = await db.q1("select method, status, length(resume_b64) n from applications");
  check(app?.method === "link" && app.status === "ready" && app.n > 1000, "application stored with resume");
  check((await db.getJob(linkJob.id))!.status === "ready", "job marked ready");
  check(validate(CV as never, { roles: [{ idx: 0, bullets: ["Raised conversion 40%"] }, { idx: 1, bullets: [] }], cover_letter: "x" }, "") !== null, "fact check rejects invented number");

  // docx is single column, no tables
  const { renderResume } = await import("../lib/resume");
  const doc = await renderResume(CV as never, { roles: [], cover_letter: "x" }, "Designer");
  const docxXml = await unzipEntry(doc.buffer, "word/document.xml");
  check(!docxXml.includes("<w:tbl") && !docxXml.includes("<w:drawing") && !docxXml.includes("<w:cols w:num"), "resume: no tables, images or columns");
  check(docxXml.includes("Senior UX Designer | Acme LLC, Dubai | Feb 2021 – Present"), "resume role line format");
  const heads = ["SUMMARY", "SKILLS", "EXPERIENCE", "EDUCATION"].map((h) => docxXml.indexOf(`>${h}<`));
  check(heads.every((v, i) => v > 0 && (i === 0 || v > heads[i - 1])), "resume heading order");

  // inbox matching
  const { matchApp, isJobMail } = await import("../lib/inbox");
  const apps = [{ id: 1, msg_id: "<m1@gmail.com>", to_email: "hr@gammatech.ae", company: "Gamma" }];
  check(matchApp({ from_addr: "sara@gammatech.ae", refs: "" }, apps)?.id === 1, "inbox match by domain");
  check(matchApp({ from_addr: "x@gmail.com", refs: "<m1@gmail.com>" }, apps)?.id === 1, "inbox match by msg_id");
  check(isJobMail({ subject: "Interview invitation", body: "" }) && !isJobMail({ subject: "Your order", body: "shipped" }), "mail keyword filter");

  // telegram ignores strangers
  process.env.OWNER_CHAT_ID = "1";
  const tgmod = await import("../lib/telegram");
  let threw = false;
  try {
    await tgmod.handleUpdate({ message: { chat: { id: 999 }, text: "/hunt" } });
  } catch {
    threw = true;
  }
  check(!threw && (await db.q("select count(*)::int n from runs"))[0].n === 2, "non-owner /hunt ignored");

  globalThis.fetch = realFetch;
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
