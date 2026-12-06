import { q, type Job } from "@/lib/db";
import { JobActions } from "@/components/client";
import { ApplyChips, Badge, Score, when } from "@/components/ui";

const VIEWS: Record<string, string[] | null> = {
  open: ["shown", "new", "selected", "ready", "failed"],
  selected: ["selected"],
  applied: ["sent", "applied"],
  skipped: ["skipped"],
  all: null,
};

type SP = Promise<Record<string, string | undefined>>;

export default async function JobsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const view = sp.view && sp.view in VIEWS ? sp.view : sp.run ? "all" : "open";
  const source = (sp.source ?? "").slice(0, 40);
  const term = (sp.q ?? "").slice(0, 80);
  const run = /^\d+$/.test(sp.run ?? "") ? Number(sp.run) : null;

  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (VIEWS[view]) add("status = any(?::text[])", VIEWS[view]);
  if (source) add("source = ?", source);
  if (term) {
    params.push(`%${term}%`);
    where.push(`(title ilike $${params.length} or company ilike $${params.length})`);
  }
  if (run) add("run_id = ?", run);
  const jobs = await q<Job>(
    `select * from jobs ${where.length ? "where " + where.join(" and ") : ""} order by score desc nulls last, found_at desc limit 300`,
    params,
  );
  const sources = await q<{ source: string; n: number }>("select source, count(*)::int n from jobs group by source order by 2 desc");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Jobs</h1>
          <div className="muted small">{jobs.length} shown{run ? ` · from hunt #${run}` : ""}</div>
        </div>
      </div>
      <form className="filters" method="get">
        <label>View
          <select name="view" defaultValue={view}>
            {Object.keys(VIEWS).map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label>Source
          <select name="source" defaultValue={source}>
            <option value="">all</option>
            {sources.map((s) => <option key={s.source} value={s.source}>{s.source} ({s.n})</option>)}
          </select>
        </label>
        <label>Search
          <input name="q" defaultValue={term} placeholder="title or company" />
        </label>
        {run && <input type="hidden" name="run" value={run} />}
        <button>Filter</button>
      </form>
      <div className="card" style={{ padding: 0 }}>
        {jobs.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>#</th><th>Score</th><th>Job</th><th>Why</th><th>Posted</th><th>Apply via</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="muted small">{j.id}</td>
                    <td><Score v={j.score} /></td>
                    <td className="title-cell">
                      <strong>{j.title}</strong>
                      <span className="muted small">{[j.company, j.location].filter(Boolean).join(" · ")}</span>
                      <div className="small muted">{j.source} · found {when(j.found_at)}</div>
                    </td>
                    <td className="small" style={{ minWidth: 170, maxWidth: 260 }}>{j.reason}</td>
                    <td className="small nowrap">{j.posted ?? "—"}</td>
                    <td><ApplyChips links={j.apply_links} email={j.email} /></td>
                    <td><Badge s={j.status} /></td>
                    <td><JobActions id={j.id} status={j.status} canApply={j.score !== null} hasEmail={!!j.email} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">No jobs match these filters.</div>}
      </div>
    </>
  );
}
