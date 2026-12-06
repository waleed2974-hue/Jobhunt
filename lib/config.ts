// Server-only settings. Never import this from a client component.
const s = (k: string, d = "") => (process.env[k] ?? d).trim();
const n = (k: string, d: number) => {
  const v = parseInt(s(k), 10);
  return Number.isFinite(v) ? v : d;
};

export const cfg = {
  DATABASE_URL: s("DATABASE_URL"),
  APP_URL: s("APP_URL").replace(/\/+$/, ""),
  ADMIN_PASSWORD: s("ADMIN_PASSWORD"),
  SESSION_SECRET: s("SESSION_SECRET"),
  CRON_SECRET: s("CRON_SECRET"),

  TELEGRAM_BOT_TOKEN: s("TELEGRAM_BOT_TOKEN"),
  TELEGRAM_WEBHOOK_SECRET: s("TELEGRAM_WEBHOOK_SECRET"),
  OWNER_CHAT_ID: s("OWNER_CHAT_ID"),

  GROQ_API_KEY: s("GROQ_API_KEY"),
  LLM_MODEL: s("LLM_MODEL", "openai/gpt-oss-120b"),

  SERPAPI_KEY: s("SERPAPI_KEY"),
  SERPAPI_GL: s("SERPAPI_GL", "ae"),
  TAVILY_API_KEY: s("TAVILY_API_KEY"),

  EMAIL_ADDRESS: s("EMAIL_ADDRESS"),
  GMAIL_APP_PASSWORD: s("GMAIL_APP_PASSWORD").replace(/\s+/g, ""),

  TIMEZONE: s("TIMEZONE", "Asia/Dubai"),
  MAX_QUERIES: n("MAX_QUERIES", 4),
  MAX_JOBS_PER_DAY: n("MAX_JOBS_PER_DAY", 15),
  MAX_SENDS_PER_DAY: n("MAX_SENDS_PER_DAY", 15),
  MIN_SCORE: n("MIN_SCORE", 65),
  DAILY_TOKEN_CAP: n("DAILY_TOKEN_CAP", 200000),
  MAX_POST_AGE_DAYS: n("MAX_POST_AGE_DAYS", 30),
};

/** Which integrations are configured (booleans only, safe to show in the UI). */
export function configStatus() {
  return {
    database: !!cfg.DATABASE_URL,
    login: cfg.ADMIN_PASSWORD.length >= 12 && cfg.SESSION_SECRET.length >= 32,
    cron: cfg.CRON_SECRET.length >= 16,
    telegram: !!cfg.TELEGRAM_BOT_TOKEN && !!cfg.OWNER_CHAT_ID && cfg.TELEGRAM_WEBHOOK_SECRET.length >= 16,
    groq: !!cfg.GROQ_API_KEY,
    serpapi: !!cfg.SERPAPI_KEY,
    tavily: !!cfg.TAVILY_API_KEY,
    gmail: !!cfg.EMAIL_ADDRESS && !!cfg.GMAIL_APP_PASSWORD,
    appUrl: !!cfg.APP_URL,
  };
}
