import { q } from "@/lib/db";
import { ActionButton } from "@/components/client";
import { Badge, when } from "@/components/ui";

export default async function InboxPage() {
  const rows = await q("select * from mail_events where type <> 'other' order by id desc limit 200");
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inbox</h1>
          <div className="muted small">Job-related mail found in your inbox (read-only: nothing is marked read, moved or deleted).</div>
        </div>
        <ActionButton url="/api/inbox" label="Check inbox now" busyLabel="Checking…" />
      </div>
      <div className="card" style={{ padding: 0 }}>
        {rows.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Received</th><th>Type</th><th>Company</th><th>Summary</th><th>Action</th><th>Deadline</th></tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id}>
                    <td className="nowrap small">{when(m.created_at)}</td>
                    <td><Badge s={m.type} /></td>
                    <td><strong>{m.company}</strong><div className="small muted">{m.from_addr}</div></td>
                    <td style={{ maxWidth: 360 }}>{m.summary ?? m.subject}</td>
                    <td className="small">{m.action ?? "—"}</td>
                    <td className="small nowrap">{m.deadline ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">Nothing yet. The inbox is checked on a schedule (see README).</div>}
      </div>
    </>
  );
}
