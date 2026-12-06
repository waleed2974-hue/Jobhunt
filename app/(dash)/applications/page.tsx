import { q } from "@/lib/db";
import { AppStatus } from "@/components/client";
import { ApplyChips, when } from "@/components/ui";

export default async function ApplicationsPage() {
  const apps = await q(
    `select a.id, a.method, a.to_email, a.subject, a.cover_letter, a.resume_name, a.kw_missing, a.status, a.sent_at,
            j.title, j.company, j.location, j.apply_links
     from applications a left join jobs j on j.id = a.job_id order by a.id desc limit 300`,
  );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Applications</h1>
          <div className="muted small">
            Emailed applications are sent automatically. For link-only jobs, download the tailored resume, apply on the site, then set the status to applied.
          </div>
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {apps.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Job</th><th>Sent to / apply via</th><th>Resume</th><th>Missing keywords</th><th>Status</th></tr></thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap small">{when(a.sent_at)}</td>
                    <td className="title-cell">
                      <strong>{a.title}</strong>
                      <span className="muted small">{[a.company, a.location].filter(Boolean).join(" · ")}</span>
                      <details>
                        <summary>Cover letter</summary>
                        <pre className="letter">{a.cover_letter}</pre>
                      </details>
                    </td>
                    <td>{a.method === "email" ? <span className="small">📧 {a.to_email}</span> : <ApplyChips links={a.apply_links ?? []} />}</td>
                    <td><a className="small" href={`/api/applications/${a.id}/resume`}>Download .docx</a></td>
                    <td className="small muted" style={{ maxWidth: 220 }}>{(a.kw_missing ?? []).slice(0, 8).join(", ") || "—"}</td>
                    <td><AppStatus id={a.id} status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">No applications yet. Select a job and press Send or Prepare.</div>}
      </div>
    </>
  );
}
