"use client";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";

async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

type Msg = { text: string; kind: "okm" | "err" | "" } | null;
const Note = ({ m }: { m: Msg }) => (m ? <div className={`msg ${m.kind}`}>{m.text}</div> : null);

export function Nav() {
  const path = usePathname();
  const items = [
    ["/", "Overview"], ["/jobs", "Jobs"], ["/searches", "Searches"], ["/applications", "Applications"],
    ["/inbox", "Inbox"], ["/profile", "Profile & settings"],
  ];
  return (
    <nav className="nav">
      {items.map(([href, label]) => (
        <Link key={href} href={href} className={(href === "/" ? path === "/" : path.startsWith(href)) ? "active" : ""}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function LoginForm() {
  const [pw, setPw] = useState("");
  const [m, setM] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api("/api/login", { method: "POST", body: JSON.stringify({ password: pw }) });
          router.replace("/");
          router.refresh();
        } catch (err) {
          setM({ text: (err as Error).message, kind: "err" });
          setBusy(false);
        }
      }}
    >
      <label>
        Password
        <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus required />
      </label>
      <button className="primary" disabled={busy || !pw}>{busy ? "Signing in…" : "Sign in"}</button>
      <Note m={m} />
    </form>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return (
    <button className="sm" onClick={async () => { await api("/api/logout", { method: "POST" }); router.replace("/login"); }}>
      Sign out
    </button>
  );
}

/** Generic POST button that shows the server's message and refreshes the page. */
export function ActionButton({ url, label, busyLabel, primary, confirm }: { url: string; label: string; busyLabel: string; primary?: boolean; confirm?: string }) {
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  const router = useRouter();
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button
        className={primary ? "primary" : ""}
        disabled={busy}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          setBusy(true);
          setM(null);
          try {
            const d = await api(url, { method: "POST" });
            setM({ text: d.message ?? (d.notified !== undefined ? `Checked. ${d.notified} update(s).` : "Done."), kind: "okm" });
            router.refresh();
          } catch (e) {
            setM({ text: (e as Error).message, kind: "err" });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? busyLabel : label}
      </button>
      <Note m={m} />
    </div>
  );
}

export function JobActions({ id, status, canApply, hasEmail }: { id: number; status: string; canApply: boolean; hasEmail: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [m, setM] = useState<Msg>(null);
  const router = useRouter();
  const done = ["sent", "applied"].includes(status);
  const set = async (s: string) => {
    setBusy(s);
    try {
      await api(`/api/jobs/${id}`, { method: "PATCH", body: JSON.stringify({ status: s }) });
      router.refresh();
    } catch (e) {
      setM({ text: (e as Error).message, kind: "err" });
    } finally {
      setBusy(null);
    }
  };
  const apply = async () => {
    if (hasEmail && !window.confirm("Email a tailored resume and cover letter to this employer now?")) return;
    setBusy("apply");
    setM(null);
    try {
      const d = await api(`/api/jobs/${id}/apply`, { method: "POST" });
      setM({ text: d.message, kind: d.ok ? "okm" : "err" });
      router.refresh();
    } catch (e) {
      setM({ text: (e as Error).message, kind: "err" });
    } finally {
      setBusy(null);
    }
  };
  if (done) return <span className="muted small">—</span>;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
        {status !== "selected" && <button className="sm" disabled={!!busy} onClick={() => set("selected")}>Select</button>}
        {status !== "skipped" && <button className="sm" disabled={!!busy} onClick={() => set("skipped")}>Skip</button>}
        {canApply && status !== "ready" && (
          <button className="sm primary" disabled={!!busy} onClick={apply} title={hasEmail ? "Tailor and email" : "Tailor resume + cover letter"}>
            {busy === "apply" ? "Working…" : hasEmail ? "Send" : "Prepare"}
          </button>
        )}
      </div>
      <Note m={m} />
    </div>
  );
}

const APP_STATUSES = ["ready", "applied", "sent", "replied", "interview", "assessment", "rejected", "offer"];
export function AppStatus({ id, status }: { id: number; status: string }) {
  const [v, setV] = useState(status);
  const router = useRouter();
  return (
    <select
      value={v}
      aria-label="Application status"
      onChange={async (e) => {
        const s = e.target.value;
        setV(s);
        try {
          await api(`/api/applications/${id}`, { method: "PATCH", body: JSON.stringify({ status: s }) });
          router.refresh();
        } catch {
          setV(status);
        }
      }}
    >
      {APP_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

export function CvUpload() {
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  const router = useRouter();
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        const file = (e.currentTarget.elements.namedItem("file") as HTMLInputElement).files?.[0];
        if (!file) return;
        setBusy(true);
        setM(null);
        const fd = new FormData();
        fd.set("file", file);
        try {
          const r = await fetch("/api/profile/cv", { method: "POST", body: fd });
          const d = await r.json();
          if (!r.ok) throw new Error(d.error);
          setM({ text: d.summary, kind: "okm" });
          router.refresh();
        } catch (err) {
          setM({ text: (err as Error).message, kind: "err" });
        } finally {
          setBusy(false);
        }
      }}
    >
      <input type="file" name="file" accept=".pdf,.docx" required />
      <button className="primary" disabled={busy}>{busy ? "Reading CV…" : "Upload CV"}</button>
      <div style={{ flexBasis: "100%" }}><Note m={m} /></div>
    </form>
  );
}

type PrefsInit = { roles: string[]; locations: string[]; keywords: string[]; exclude: string[]; min_salary: number | null; paused: boolean };
export function PrefsForm({ init }: { init: PrefsInit }) {
  const [p, setP] = useState({
    roles: init.roles.join(", "), locations: init.locations.join(", "), keywords: init.keywords.join(", "),
    exclude: init.exclude.join(", "), min_salary: init.min_salary?.toString() ?? "", paused: init.paused,
  });
  const [m, setM] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const field = (k: keyof typeof p, label: string, hint: string) => (
    <label>
      {label}
      <input value={p[k] as string} placeholder={hint} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
    </label>
  );
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api("/api/profile/prefs", { method: "PUT", body: JSON.stringify(p) });
          setM({ text: "Saved.", kind: "okm" });
          router.refresh();
        } catch (err) {
          setM({ text: (err as Error).message, kind: "err" });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-grid">
        {field("roles", "Target roles", "UI/UX Designer, Product Designer")}
        {field("locations", "Locations", "Dubai, Abu Dhabi")}
        {field("keywords", "Must include (any)", "Figma, SaaS")}
        {field("exclude", "Exclude words", "intern, unpaid")}
        {field("min_salary", "Min monthly salary", "15000")}
        <label style={{ alignContent: "end" }}>
          <span className="row" style={{ fontWeight: 500, color: "var(--text)" }}>
            <input type="checkbox" checked={p.paused} onChange={(e) => setP({ ...p, paused: e.target.checked })} /> Pause daily hunt and inbox watch
          </span>
        </label>
      </div>
      <div className="row">
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save preferences"}</button>
        <Note m={m} />
      </div>
    </form>
  );
}
