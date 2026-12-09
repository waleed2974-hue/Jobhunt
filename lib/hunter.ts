// Job hunt: search APIs → dedupe → filters (code) → batch score (LLM) → top matches shown.
import { cfg } from "./config";
import { addUsage, getProfile, json, kvGet, kvSet, q, q1, today, type Cv, type Job, type Prefs } from "./db";
import { BudgetExceeded, chatJson, LLMError, RateLimited } from "./llm";
import * as prompts from "./prompts";
import { googleJobs, isListingPage, tavilyBoards, type Cand } from "./sources";
import { extractEmails, normKey, staleReason } from "./text";

const MAX_SCORE_PER_RUN = 40;

const COUNTRIES = /^(uae|u\.a\.e\.?|united arab emirates|emirates|ksa|saudi arabia|qatar|oman|bahrain|kuwait|india|pakistan|uk|usa|united states|united kingdom)$/i;

/** "Dubai Investment City (DIC), Dubai, UAE" → "Dubai". Job search engines need a city, not an address. */
export function cityOf(loc: string): string {
  const parts = (loc || "")
    .replace(/\([^)]*\)/g, " ")
    .split(/[,|/]/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const nonCountry = parts.filter((p) => !COUNTRIES.test(p));
  return (nonCountry[nonCountry.length - 1] ?? parts[0] ?? "").slice(0, 40);
}

export function buildQueries(cv: Cv, prefs: Prefs): { query: string; location: string }[] {
  const roles = prefs.roles?.length ? prefs.roles : cv.target_roles;
  const locs = [...new Set((prefs.locations?.length ? prefs.locations : [""]).map(cityOf))];
  const out: { query: string; location: string }[] = [];
  for (const r of roles) for (const l of locs) out.push({ query: r, location: l });
  return out.slice(0, Math.max(1, cfg.MAX_QUERIES));
}

function keywordReason(c: Cand, prefs: Prefs): string | null {
  const blob = `${c.title} ${c.company} ${c.description}`.toLowerCase();
  const ex = (prefs.exclude ?? []).find((w) => w && blob.includes(w.toLowerCase()));
  if (ex) return `excluded word "${ex}"`;
  const kws = (prefs.keywords ?? []).filter(Boolean).map((k) => k.toLowerCase());
  if (kws.length && blob.length > 80 && !kws.some((k) => blob.includes(k))) return "no keyword match";
  return null;
}

function slim(cv: Cv, prefs: Prefs) {
  return {
    headline: cv.headline,
    seniority: cv.seniority,
    years: cv.years_exp,
    skills: cv.skills.slice(0, 25),
    titles: cv.roles.map((r) => r.title).slice(0, 6),
    location: cv.contact?.location,
    want: { roles: prefs.roles, locations: prefs.locations, min_salary: prefs.min_salary },
  };
}

type Pending = Cand & { searchId: number; emails: string[] };

async function insertJob(runId: number, c: Pending, f: { score: number | null; reason: string; status: string; title?: string; company?: string; location?: string }) {
  const row = await q1<{ id: number }>(
    `insert into jobs(run_id,search_id,source,url,title,company,location,email,apply_links,description,posted,score,reason,status)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14) on conflict(url) do nothing returning id`,
    [
      runId, c.searchId, c.source, c.url, (f.title || c.title || "Untitled").slice(0, 200), (f.company ?? c.company).slice(0, 120) || null,
      (f.location ?? c.location).slice(0, 120) || null, c.emails[0] ?? null, json(c.apply_links), c.description.slice(0, 8000),
      c.posted, f.score, f.reason.slice(0, 160), f.status,
    ],
  );
  return row?.id ?? null;
}

export type HuntResult = { runId: number; shown: Job[]; message: string };

export async function hunt(trigger: "cron" | "manual" | "telegram"): Promise<HuntResult> {
  const prof = await getProfile();
  if (!prof) return { runId: 0, shown: [], message: "Upload your CV first." };
  if (!cfg.SERPAPI_KEY && !cfg.TAVILY_API_KEY) return { runId: 0, shown: [], message: "No job source configured (SERPAPI_KEY or TAVILY_API_KEY)." };
  const { cv, prefs } = prof;
  const run = await q1<{ id: number }>("insert into runs(trigger) values($1) returning id", [trigger]);
  const runId = run!.id;
  const notes: string[] = [];

  // 1. search
  const pending: Pending[] = [];
  const seenUrl = new Set<string>();
  const seenKey = new Set<string>();
  let results = 0;
  const queries = buildQueries(cv, prefs);
  const tasks: { source: string; query: string; location: string; fn: () => Promise<Cand[]> }[] = [];
  for (const { query, location } of queries) {
    if (cfg.SERPAPI_KEY) tasks.push({ source: "google_jobs", query, location, fn: () => googleJobs(query, location) });
  }
  if (cfg.TAVILY_API_KEY) {
    for (const { query, location } of queries.slice(0, 2))
      tasks.push({ source: "job_boards", query, location, fn: () => tavilyBoards(query, location) });
  }

  // Run all searches at once so one slow source can't eat the time budget.
  const settled = await Promise.allSettled(tasks.map((t) => t.fn()));
  for (const [ti, t] of tasks.entries()) {
    const res = settled[ti];
    let cands: Cand[] = [];
    let error: string | null = null;
    if (res.status === "fulfilled") {
      cands = res.value;
      await addUsage("searches");
    } else {
      const e = res.reason as Error;
      error = (e?.name === "TimeoutError" ? `no answer within 60 s for "${t.query} ${t.location}"` : e?.message ?? String(e)).slice(0, 200);
      notes.push(`${t.source}: ${error}`);
    }
    results += cands.length;
    const s = await q1<{ id: number }>(
      "insert into searches(run_id,source,query,location,results,error) values($1,$2,$3,$4,$5,$6) returning id",
      [runId, t.source, t.query, t.location, cands.length, error],
    );
    let fresh = 0;
    for (const c of cands) {
      const key = normKey(`${c.title} ${c.company}`);
      if (seenUrl.has(c.url) || seenKey.has(key)) continue;
      seenUrl.add(c.url);
      seenKey.add(key);
      const known = await q1(
        "select 1 from jobs where url=$1 or (lower(title)=lower($2) and lower(coalesce(company,''))=lower($3) and $3<>'')",
        [c.url, c.title, c.company],
      );
      if (known) continue;
      fresh++;
      pending.push({ ...c, searchId: s!.id, emails: extractEmails(c.description) });
    }
    await q("update searches set new_jobs=$1 where id=$2", [fresh, s!.id]);
  }

  // 2. filters in code (stored as skipped so the dashboard shows everything found)
  const toScore: Pending[] = [];
  for (const c of pending) {
    const why = staleReason(c.posted, c.description) || keywordReason(c, prefs) || (isListingPage(c) ? "list page, not one job" : null);
    if (why) await insertJob(runId, c, { score: null, reason: why, status: "skipped" });
    else if (!c.apply_links.length && !c.emails.length) await insertJob(runId, c, { score: null, reason: "no apply link or email", status: "skipped" });
    else toScore.push(c);
  }

  // 3. batch score, 5 per call
  let scored = 0;
  const profile = slim(cv, prefs);
  const batchList = toScore.slice(0, MAX_SCORE_PER_RUN);
  for (let b = 0; b < batchList.length; b += 5) {
    const batch = batchList.slice(b, b + 5);
    let items: Record<number, { is_job?: boolean; title?: string; company?: string; location?: string; score?: number; reason?: string }> = {};
    try {
      const res = await chatJson<{ items?: unknown[] }>(
        prompts.SCORE,
        {
          today: today(),
          cv: profile,
          jobs: batch.map((c, i) => ({
            i, title: c.title, company: c.company, location: c.location, posted: c.posted,
            text: c.description.slice(0, 1200),
          })),
        },
        600,
        0.2,
      );
      for (const it of res.items ?? []) if (it && typeof it === "object" && "i" in it) items[Number((it as { i: unknown }).i)] = it as never;
    } catch (e) {
      if (e instanceof BudgetExceeded || e instanceof RateLimited) {
        notes.push(`scoring stopped: ${e.message}`);
        break;
      }
      if (e instanceof LLMError) notes.push(`score batch failed: ${e.message.slice(0, 120)}`);
      continue; // unscored jobs are not stored → retried next hunt
    }
    for (const [i, c] of batch.entries()) {
      const it = items[i];
      if (!it) continue;
      const score = it.is_job === false ? 0 : Math.max(0, Math.min(100, Math.round(Number(it.score) || 0)));
      await insertJob(runId, c, {
        score,
        reason: it.reason || "",
        status: score >= cfg.MIN_SCORE ? "new" : "skipped",
        title: it.title || c.title,
        company: c.company || it.company || "",
        location: c.location || it.location || "",
      });
      scored++;
    }
  }

  // 4. pick today's top matches
  const key = `shown:${today()}`;
  const shownToday = Number((await kvGet(key)) ?? 0);
  const remaining = Math.max(0, cfg.MAX_JOBS_PER_DAY - shownToday);
  const shown = await q<Job>(
    "update jobs set status='shown' where id in (select id from jobs where status='new' and score>=$1 order by score desc limit $2) returning *",
    [cfg.MIN_SCORE, remaining],
  );
  shown.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  await kvSet(key, String(shownToday + shown.length));
  await q("update runs set finished_at=now(), results=$1, new_jobs=$2, scored=$3, shown=$4, note=$5 where id=$6", [
    results, pending.length, scored, shown.length, notes.join(" | ").slice(0, 1000) || null, runId,
  ]);

  const message = shown.length
    ? `Found ${shown.length} matching job(s) from ${results} results.`
    : remaining === 0
      ? `Daily limit of ${cfg.MAX_JOBS_PER_DAY} matches reached. More tomorrow.`
      : `No new matching jobs this time (${results} results, ${pending.length} new).`;
  return { runId, shown, message: notes.length ? `${message}\n⚠️ ${notes.join("\n⚠️ ")}` : message };
}
