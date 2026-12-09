// Job sources. Official/search APIs only: no scraping of LinkedIn, Indeed, Naukrigulf or Dubizzle.
import { cfg } from "./config";
import type { ApplyLink } from "./db";

export type Cand = {
  source: string;
  url: string;
  title: string;
  company: string;
  location: string;
  description: string;
  posted: string | null;
  apply_links: ApplyLink[];
};

/** Google for Jobs via SerpApi: aggregates LinkedIn, Indeed, Naukrigulf, Bayt, company sites, with apply links. */
export async function googleJobs(query: string, location: string): Promise<Cand[]> {
  const u = new URL("https://serpapi.com/search.json");
  u.searchParams.set("engine", "google_jobs");
  u.searchParams.set("q", [query, location].filter(Boolean).join(" "));
  u.searchParams.set("hl", "en");
  if (cfg.SERPAPI_GL) u.searchParams.set("gl", cfg.SERPAPI_GL);
  u.searchParams.set("api_key", cfg.SERPAPI_KEY);
  const r = await fetch(u, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`SerpApi HTTP ${r.status}`);
  const data = await r.json();
  if (data.error && !String(data.error).includes("hasn't returned any results")) throw new Error(`SerpApi: ${data.error}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data.jobs_results ?? []).map((j: any): Cand => {
    const links: ApplyLink[] = (j.apply_options ?? [])
      .filter((a: { link?: string }) => a?.link?.startsWith("http"))
      .map((a: { title?: string; link: string }) => ({ title: a.title || new URL(a.link).hostname, link: a.link }));
    const highlights = (j.job_highlights ?? [])
      .map((h: { title?: string; items?: string[] }) => `${h.title ?? ""}: ${(h.items ?? []).join("; ")}`)
      .join("\n");
    return {
      source: "google_jobs",
      url: links[0]?.link || j.share_link || `google_jobs:${j.job_id}`,
      title: j.title ?? "",
      company: j.company_name ?? "",
      location: j.location ?? "",
      description: [j.description ?? "", highlights].filter(Boolean).join("\n"),
      posted: j.detected_extensions?.posted_at ?? null,
      apply_links: links.slice(0, 6),
    };
  });
}

const SITE_DOMAINS = ["dubizzle.com", "naukrigulf.com", "bayt.com", "gulftalent.com"];

/** Tavily web search restricted to regional job boards: returns listing links + snippets (search results only). */
export async function tavilyBoards(query: string, location: string): Promise<Cand[]> {
  const r = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.TAVILY_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `${query} job ${location}`.trim(),
      max_results: 10,
      search_depth: "basic",
      include_domains: SITE_DOMAINS,
      time_range: cfg.MAX_POST_AGE_DAYS <= 7 ? "week" : "month",
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`Tavily HTTP ${r.status}`);
  const data = await r.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data.results ?? []).filter((x: any) => x?.url?.startsWith("http")).map((x: any): Cand => {
    const host = new URL(x.url).hostname.replace(/^www\./, "");
    const board = host.split(".").slice(-2)[0];
    return {
      source: board,
      url: x.url,
      title: (x.title ?? "").slice(0, 200),
      company: "",
      location,
      description: x.content ?? "",
      posted: null,
      apply_links: [{ title: board[0].toUpperCase() + board.slice(1), link: x.url }],
    };
  });
}

/** Search-result pages that list many jobs (category/search pages) rather than one vacancy. */
export function isListingPage(c: Cand): boolean {
  return /\/(jobs?|search|vacancies)\/?(\?|$)|[?&](q|keywords?)=/i.test(c.url) && !/\d{5,}/.test(c.url);
}
