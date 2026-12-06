import { cfg } from "./config";

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Query = (text: string, params: unknown[]) => Promise<Row[]>;

let _q: Query | null = null;

async function conn(): Promise<Query> {
  if (_q) return _q;
  const url = cfg.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (url.startsWith("pglite")) {
    // Local tests only (in-memory Postgres). Never bundled for Vercel.
    const mod = "@electric-sql/pglite";
    const { PGlite } = await import(/* webpackIgnore: true */ mod);
    const db = new PGlite(url.slice("pglite:".length) || undefined);
    _q = async (t, p) => (await db.query(t, p)).rows as Row[];
  } else {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    _q = (t, p) => sql.query(t, p) as Promise<Row[]>;
  }
  return _q;
}

/** Parameterised query ($1, $2 …). Never interpolate user input into `text`. */
export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await (await conn())(text, params)) as T[];
}

export async function q1<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  return (await q<T>(text, params))[0] ?? null;
}

export const json = (v: unknown) => JSON.stringify(v ?? null);

export function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: cfg.TIMEZONE }); // YYYY-MM-DD
}

// ---- key/value ----
export async function kvGet(k: string): Promise<string | null> {
  return (await q1<{ v: string }>("select v from kv where k=$1", [k]))?.v ?? null;
}
export async function kvSet(k: string, v: string) {
  await q("insert into kv(k,v) values($1,$2) on conflict(k) do update set v=excluded.v", [k, v]);
}
export const isPaused = async () => (await kvGet("paused")) === "1";

// ---- usage ----
export type Usage = { date: string; llm_tokens: number; searches: number; sends: number };
export async function usage(): Promise<Usage> {
  await q("insert into usage(date) values($1) on conflict do nothing", [today()]);
  return (await q1<Usage>("select * from usage where date=$1", [today()]))!;
}
export async function addUsage(field: "llm_tokens" | "searches" | "sends", by = 1) {
  if (!["llm_tokens", "searches", "sends"].includes(field)) throw new Error("bad field");
  await usage();
  await q(`update usage set ${field}=${field}+$1 where date=$2`, [by, today()]);
}

// ---- profile ----
export type Prefs = {
  roles: string[];
  locations: string[];
  keywords: string[];
  exclude: string[];
  min_salary: number | null;
};
export type Profile = { cv_text: string; cv: Cv; prefs: Prefs; updated_at: Date };
export type Cv = {
  name?: string;
  contact?: { email?: string; phone?: string; linkedin?: string; location?: string };
  headline?: string;
  summary?: string;
  skills: string[];
  roles: { title?: string; company?: string; location?: string; start?: string; end?: string; bullets: string[] }[];
  education: (string | Record<string, unknown>)[];
  certs: (string | Record<string, unknown>)[];
  target_roles: string[];
  seniority?: string;
  years_exp?: number;
};

export async function getProfile(): Promise<Profile | null> {
  const r = await q1("select cv_text, cv_json, prefs, updated_at from profile where id=1");
  if (!r || !r.cv_json) return null;
  return { cv_text: r.cv_text, cv: r.cv_json, prefs: r.prefs ?? {}, updated_at: r.updated_at };
}

export async function saveProfile(cvText: string, cv: Cv, prefs: Prefs) {
  await q(
    `insert into profile(id, cv_text, cv_json, prefs, updated_at) values(1,$1,$2::jsonb,$3::jsonb,now())
     on conflict(id) do update set cv_text=excluded.cv_text, cv_json=excluded.cv_json,
     prefs=excluded.prefs, updated_at=now()`,
    [cvText, json(cv), json(prefs)],
  );
}

export async function savePrefs(prefs: Prefs) {
  await q("update profile set prefs=$1::jsonb, updated_at=now() where id=1", [json(prefs)]);
}

// ---- jobs ----
export type ApplyLink = { title: string; link: string };
export type Job = {
  id: number;
  run_id: number | null;
  search_id: number | null;
  source: string;
  url: string;
  title: string;
  company: string | null;
  location: string | null;
  email: string | null;
  apply_links: ApplyLink[];
  description: string | null;
  posted: string | null;
  score: number | null;
  reason: string | null;
  status: string;
  found_at: Date;
};

export const getJob = (id: number) => q1<Job>("select * from jobs where id=$1", [id]);
export async function setJobStatus(id: number, status: string) {
  await q("update jobs set status=$1 where id=$2", [status, id]);
}
