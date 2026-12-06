import { cfg, configStatus } from "@/lib/config";
import { getProfile, isPaused } from "@/lib/db";
import { ActionButton, CvUpload, PrefsForm } from "@/components/client";
import { when } from "@/components/ui";

const LABELS: Record<string, string> = {
  database: "Database (DATABASE_URL)",
  login: "Login (ADMIN_PASSWORD, SESSION_SECRET)",
  cron: "Cron (CRON_SECRET)",
  telegram: "Telegram (TELEGRAM_BOT_TOKEN, OWNER_CHAT_ID, TELEGRAM_WEBHOOK_SECRET)",
  groq: "Groq LLM (GROQ_API_KEY)",
  serpapi: "Google Jobs (SERPAPI_KEY)",
  tavily: "Dubizzle / Naukrigulf / Bayt search (TAVILY_API_KEY)",
  gmail: "Gmail (EMAIL_ADDRESS, GMAIL_APP_PASSWORD)",
  appUrl: "Public URL (APP_URL)",
};

export default async function ProfilePage() {
  const [prof, paused] = await Promise.all([getProfile(), isPaused()]);
  const cs = configStatus();
  const cv = prof?.cv;
  return (
    <>
      <div className="page-head"><h1>Profile & settings</h1></div>
      <div className="stack">
        <div className="card stack">
          <h2 style={{ margin: 0 }}>CV</h2>
          {cv ? (
            <div>
              <strong>{cv.name}</strong> <span className="muted">· {cv.headline}</span>
              <div className="small muted">
                {cv.years_exp ?? "?"} years · {cv.seniority} · updated {when(prof!.updated_at)}
              </div>
              <ul className="small" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {cv.roles.map((r, i) => <li key={i}>{r.title} — {r.company} ({r.start} – {r.end})</li>)}
              </ul>
              <div className="small muted" style={{ marginTop: 6 }}>Skills: {cv.skills.slice(0, 20).join(", ")}</div>
            </div>
          ) : <div className="muted">No CV uploaded yet.</div>}
          <CvUpload />
        </div>

        {prof && (
          <div className="card">
            <h2>Search preferences</h2>
            <PrefsForm init={{ ...prof.prefs, paused }} />
          </div>
        )}

        <div className="card">
          <h2>Limits</h2>
          <div className="small">
            Up to {cfg.MAX_QUERIES} queries per hunt · {cfg.MAX_JOBS_PER_DAY} matches/day · {cfg.MAX_SENDS_PER_DAY} emails/day · min score {cfg.MIN_SCORE} ·
            posts older than {cfg.MAX_POST_AGE_DAYS} days dropped · {cfg.LLM_MODEL}
          </div>
          <div className="small muted">Change these with environment variables in Vercel.</div>
        </div>

        <div className="card">
          <h2>Integrations</h2>
          <table>
            <tbody>
              {Object.entries(cs).map(([k, v]) => (
                <tr key={k}>
                  <td>{LABELS[k] ?? k}</td>
                  <td>{v ? <span className="badge b-good">configured</span> : <span className="badge b-bad">missing</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ marginTop: 12, alignItems: "start" }}>
            <ActionButton
              url="/api/telegram/setup"
              label="Connect Telegram webhook"
              busyLabel="Connecting…"
              confirm="Point the Telegram bot at this deployment? Stop any locally running copy of the bot first."
            />
          </div>
        </div>
      </div>
    </>
  );
}
