import Link from "next/link";
import { cfg, configStatus } from "@/lib/config";
import { getProfile, isPaused, q, q1, usage, type Job } from "@/lib/db";
import { ActionButton } from "@/components/client";
import { ApplyChips, Badge, Kpi, Score, when } from "@/components/ui";

export default async function Overview() {
  const cs = configStatus();
  const [prof, u, paused] = await Promise.all([getProfile(), usage(), isPaused()]);
  const k = (await q1<Record<string, number>>(
    `select (select count(*) from jobs)::int found,
            (select count(*) from jobs where score >= $1)::int matches,
            (select count(*) from jobs where status='selected')::int selected,
            (select count(*) from applications where status <> 'ready')::int applied,
            (select count(*) from applications where status in ('interview','assessment','offer'))::int interviews,
            (select count(*) from searches)::int searches`,
    [cfg.MIN_SCORE],
  ))!;
  const latest = await q<Job>(
    "select * from jobs where status in ('shown','new','selected','ready') order by found_at desc, score desc limit 8",
  );
  const runs = await q("select * from runs order by id desc limit 5");
  const mails = await q("select * from mail_events where type not in ('other','job_alert') order by id desc limit 5");
  const cap = Math.floor(cfg.DAILY_TOKEN_CAP * 0.9);
  const missing = Object.entries(cs).filter(([, v]) => !v).map(([key]) => key);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <div className="muted small">
            {prof ? `${prof.cv.name ?? "Your CV"} · ${prof.prefs.roles.join(", ")}` : "No CV yet"}
            {paused && " · ⏸ paused"}
          </div>
        </div>
        <div className="row" style={{ alignItems: "start" }}>
          <ActionButton url="/api/inbox" label="Check inbox" busyLabel="Checking…" />
          <ActionButton url="/api/hunt" label="Hunt now" busyLabel="Hunting… (1–3 min)" primary />
        </div>
      </div>

      {(missing.length > 0 || !prof) && (
        <div className="card" style={{ marginBottom: 16, borderColor: "var(--warn)" }}>
          <h2>Finish setup</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {!prof && <li>Upload your CV on <Link href="/profile">Profile</Link>.</li>}
            {missing.map((m) => <li key={m}>Configure <code>{m}</code> in Vercel environment variables (see README).</li>)}
          </ul>
        </div>
      )}

      <div className="kpis">
        <Kpi label="Jobs found" value={k.found} sub={`${k.searches} searches`} />
        <Kpi label={`Matches (≥${cfg.MIN_SCORE})`} value={k.matches} />
        <Kpi label="Selected" value={k.selected} />
        <Kpi label="Applied" value={k.applied} />
        <Kpi label="Interviews" value={k.interviews} />
      </div>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2>Today</h2>
          <div className="small muted">LLM tokens</div>
          <div className="meter"><span style={{ width: `${Math.min(100, (u.llm_tokens / cap) * 100)}%` }} /></div>
          <div className="small num">{u.llm_tokens.toLocaleString()} / {cap.toLocaleString()} (stops at 90% of cap)</div>
          <div className="row" style={{ marginTop: 12, gap: 24 }}>
            <div><div className="small muted">Searches</div><strong className="num">{u.searches}</strong></div>
            <div><div className="small muted">Emails sent</div><strong className="num">{u.sends} / {cfg.MAX_SENDS_PER_DAY}</strong></div>
          </div>
        </div>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>Recent hunts</h2>
            <Link className="small" href="/searches">All searches →</Link>
          </div>
          {runs.length ? (
            <table>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{when(r.started_at)}</td>
                    <td><Badge s={r.trigger} /></td>
                    <td className="num small">{r.results} found · {r.new_jobs} new · <strong>{r.shown} matched</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="empty">No hunts yet.</div>}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Latest matches</h2>
          <Link className="small" href="/jobs">All jobs →</Link>
        </div>
        {latest.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Score</th><th>Job</th><th>Posted</th><th>Apply</th><th>Status</th></tr></thead>
              <tbody>
                {latest.map((j) => (
                  <tr key={j.id}>
                    <td><Score v={j.score} /></td>
                    <td className="title-cell"><strong>{j.title}</strong><span className="muted small">{j.company} · {j.location}</span></td>
                    <td className="small nowrap">{j.posted ?? "—"}</td>
                    <td><ApplyChips links={j.apply_links} email={j.email} /></td>
                    <td><Badge s={j.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">No open matches. Run a hunt.</div>}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Inbox updates</h2>
          <Link className="small" href="/inbox">All →</Link>
        </div>
        {mails.length ? (
          <table>
            <tbody>
              {mails.map((m) => (
                <tr key={m.id}>
                  <td className="nowrap small">{when(m.created_at)}</td>
                  <td><Badge s={m.type} /></td>
                  <td><strong>{m.company}</strong> <span className="muted">{m.summary ?? m.subject}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="empty">No replies yet.</div>}
      </div>
    </>
  );
}
