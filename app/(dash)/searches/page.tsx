import Link from "next/link";
import { q } from "@/lib/db";
import { ActionButton } from "@/components/client";
import { Badge, when } from "@/components/ui";

export default async function SearchesPage() {
  const runs = await q("select * from runs order by id desc limit 60");
  const ids = runs.map((r) => r.id);
  const searches = ids.length ? await q("select * from searches where run_id = any($1::int[]) order by id", [ids]) : [];
  const byRun = new Map<number, typeof searches>();
  for (const s of searches) byRun.set(s.run_id, [...(byRun.get(s.run_id) ?? []), s]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Searches</h1>
          <div className="muted small">Every hunt and each query it ran. Click a hunt to see all jobs it found, including skipped ones.</div>
        </div>
        <ActionButton url="/api/hunt" label="Hunt now" busyLabel="Hunting… (1–3 min)" primary />
      </div>
      <div className="stack">
        {runs.length === 0 && <div className="card empty">No hunts yet.</div>}
        {runs.map((r) => (
          <div className="card" key={r.id}>
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <div className="row">
                <strong>Hunt #{r.id}</strong>
                <Badge s={r.trigger} />
                <span className="muted small">{when(r.started_at)}{!r.finished_at && " · running or interrupted"}</span>
              </div>
              <div className="row small num">
                <span>{r.results} results</span>·<span>{r.new_jobs} new</span>·<span>{r.scored} scored</span>·<strong>{r.shown} matched</strong>
                <Link href={`/jobs?run=${r.id}&view=all`}>View jobs →</Link>
              </div>
            </div>
            {r.note && <div className="msg err small" style={{ marginBottom: 8 }}>{r.note}</div>}
            <div className="table-wrap">
              <table>
                <thead><tr><th>Source</th><th>Query</th><th>Location</th><th>Results</th><th>New</th><th></th></tr></thead>
                <tbody>
                  {(byRun.get(r.id) ?? []).map((s) => (
                    <tr key={s.id}>
                      <td><Badge s={s.source} /></td>
                      <td>{s.query}</td>
                      <td className="muted">{s.location || "—"}</td>
                      <td className="num">{s.results}</td>
                      <td className="num">{s.new_jobs}</td>
                      <td className="small" style={{ color: "var(--bad)" }}>{s.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
