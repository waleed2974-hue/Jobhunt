import { cfg } from "./config";

// ---------- HTML ----------
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function unescapeHtml(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

export function htmlToText(h: string): string {
  let t = (h || "").replace(/<(script|style|head|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  t = t.replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n").replace(/<[^>]+>/g, " ");
  t = unescapeHtml(t).replace(/[ \t\r\f\v]+/g, " ");
  return t.replace(/\n\s*\n+/g, "\n").trim();
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function textToHtml(t: string): string {
  return (t || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

// ---------- emails published in a post ----------
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const OBF_AT = /\s*[[({]\s*at\s*[\])}]\s*/gi;
const OBF_DOT = /\s*[[({]\s*dot\s*[\])}]\s*/gi;
const BAD_LOCAL =
  /^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|bounces?|postmaster|abuse|webmaster|unsubscribe|privacy|example|test|user|name|yourname|your\.name|email|someone|john\.?doe)$/i;
const BAD_DOMAIN =
  /(sentry|wixpress|example\.|domain\.com$|email\.com$|yourcompany|company\.com$|mailchimp|sendgrid|mandrill|amazonses|mailgun|sparkpost|hubspotemail|track|w3\.org|schema\.org|cloudflare)/i;
const BOARDS = [
  "indeed", "linkedin", "glassdoor", "bayt.", "naukri", "gulftalent", "monster", "dubizzle", "jooble",
  "ziprecruiter", "careerjet", "jobsdb", "seek.", "totaljobs", "reed.co", "simplyhired", "adzuna", "laimoon",
  "drjob", "wuzzuf", "tanqeeb", "recruit.net", "jobrapido", "talent.com", "workable", "lever.co", "greenhouse",
  "smartrecruiters", "jobvite", "myworkday", "dice.com",
];
const ASSET = /\.(png|jpe?g|gif|svg|webp|css|js|ico)$/i;

export function extractEmails(text: string): string[] {
  const blob = (text || "").slice(0, 400000).replace(OBF_AT, "@").replace(OBF_DOT, ".");
  const out: string[] = [];
  for (const raw of blob.match(EMAIL_RE) ?? []) {
    const e = raw.replace(/^\.+|\.+$/g, "").toLowerCase();
    const [local, dom = ""] = e.split("@");
    if (
      out.includes(e) || ASSET.test(e) || BAD_LOCAL.test(local) || BAD_DOMAIN.test(dom) ||
      /^[0-9a-f]{16,}$/.test(local) || BOARDS.some((b) => dom.includes(b))
    ) continue;
    out.push(e);
  }
  return out.slice(0, 5);
}

// ---------- freshness ----------
const POSTED_RE = /\b(\d{1,2}|an?)\+?\s*(minute|hour|day|week|month|year)s?\s+ago\b|\bposted\s+(today|yesterday)\b/i;
const EXPIRED_RE =
  /\b(this (job|position|vacancy|posting) (has )?(expired|closed|is no longer)|no longer (accepting|available|open)|job (has )?expired|position (has been )?filled|applications? (are |is )?closed|vacancy (is )?closed)\b/i;
const UNIT_DAYS: Record<string, number> = { minute: 0, hour: 0, day: 1, week: 7, month: 30, year: 365 };

/** Age in days from text like "3 days ago" (null if unknown). */
export function ageDays(text: string | null | undefined): number | null {
  const m = POSTED_RE.exec(text || "");
  if (!m) return null;
  if (m[3]) return m[3].toLowerCase() === "today" ? 0 : 1;
  const nn = /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
  return nn * UNIT_DAYS[m[2].toLowerCase()];
}

/** Reason the post should be dropped (expired / too old), or null. */
export function staleReason(posted: string | null | undefined, body: string | null | undefined): string | null {
  if (EXPIRED_RE.test((body || "").slice(0, 6000))) return "expired";
  const age = ageDays(posted) ?? ageDays((body || "").slice(0, 6000));
  if (age !== null && age > cfg.MAX_POST_AGE_DAYS) return `posted ${age} days ago`;
  return null;
}

export const normKey = (s: string) => s.toLowerCase().replace(/\W+/g, " ").trim();
