import { cfg } from "@/lib/config";

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: cfg.TIMEZONE, ...opts });
const dt = fmt({ day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export const when = (d: Date | string | null | undefined) => (d ? dt.format(new Date(d)) : "—");

const STATUS_TONE: Record<string, string> = {
  shown: "b-acc", new: "b-acc", selected: "b-warn", ready: "b-warn", sent: "b-good", applied: "b-good",
  replied: "b-acc", interview: "b-good", assessment: "b-warn", offer: "b-good", rejected: "b-bad",
  failed: "b-bad", skipped: "", recruiter_reply: "b-acc", rejection: "b-bad", job_alert: "", other: "",
};
export function Badge({ s }: { s: string }) {
  return <span className={`badge ${STATUS_TONE[s] ?? ""}`}>{s.replace(/_/g, " ")}</span>;
}

export function Score({ v }: { v: number | null }) {
  if (v === null || v === undefined) return <span className="muted">—</span>;
  const color = v >= 80 ? "var(--good)" : v >= cfg.MIN_SCORE ? "var(--accent)" : "var(--muted)";
  return <span className="score" style={{ color }}>{v}</span>;
}

export function ApplyChips({ links, email }: { links: { title: string; link: string }[]; email?: string | null }) {
  return (
    <div className="chips">
      {email && <a className="chip" href={`mailto:${email}`}>{email}</a>}
      {(links ?? []).slice(0, 4).map((a) =>
        a.link.startsWith("http") ? (
          <a key={a.link} className="chip" href={a.link} target="_blank" rel="noopener noreferrer nofollow">{a.title}</a>
        ) : null,
      )}
    </div>
  );
}

export function Kpi({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="small muted">{sub}</div>}
    </div>
  );
}
