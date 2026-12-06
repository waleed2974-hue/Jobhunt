# JobBot Web

A private web dashboard and Telegram bot that finds jobs for you, scores them against your CV, and writes a tailored ATS resume and cover letter for each one. Built with Next.js, it runs on Vercel and stores its data in Neon Postgres.

- **Job search**: Google for Jobs (via SerpApi) lists postings from LinkedIn, Indeed, Naukrigulf, Bayt and company career sites, each with **direct apply links**. Tavily optionally adds listings from Dubizzle, Naukrigulf, Bayt and GulfTalent. No job site is scraped. Their terms forbid it, and they block Vercel's servers anyway.
- **Applying**:
  - If the post publishes an email, JobBot emails your tailored resume (`.docx`) and cover letter from your Gmail.
  - If it only has an apply link, JobBot prepares the resume and cover letter for you to download. You apply on the site, then mark the job applied.
- **Dashboard** pages:
  - **Overview**: KPIs and today's usage.
  - **Jobs**: every job found, including skipped ones and why they were skipped.
  - **Searches**: every hunt and the queries it ran.
  - **Applications**, **Inbox**, and **Profile & settings**.
- **Telegram**: the same commands as the desktop bot (`/hunt`, ✅/❌ cards, `send`, `/status`, …), through a webhook.
- **Inbox watch**: reads your Gmail read-only and reports interviews, rejections, offers and assessments.

## Security
- Every page and API route needs a login, except the three that check their own secret:
  - `/api/telegram` checks Telegram's secret header.
  - `/api/cron/*` checks `Authorization: Bearer CRON_SECRET`.
- **Login**: one password (`ADMIN_PASSWORD`). The session is an HMAC-signed, `httpOnly`, `Secure`, `SameSite=Strict` cookie that lasts 7 days. Login is rate-limited to 5 failed attempts per IP and 30 overall per 15 minutes.
- **Request forgery**: any request that changes data must come from the site's own origin.
- **Headers**: Content-Security-Policy, HSTS, `X-Frame-Options: DENY`, `nosniff` and `noindex`.
- **Keys**: API keys are only used on the server and never sent to the browser. SQL is always parameterised. Uploads are limited to PDF/DOCX of 4 MB or less.
- **Telegram**: only `OWNER_CHAT_ID` gets answers. Nothing is emailed until you press **Send** or type `send`. Emails are capped at `MAX_SENDS_PER_DAY`, and the same job is never sent twice to the same address.
- **Resume fact check**: the tailored resume can only reword and reorder what's in your CV. Companies and dates come straight from the CV, and if the LLM adds a number that isn't in your CV, the result is rejected.

## Deploy (about 15 minutes)

### 1. Push to GitHub
```
cd jobbot-web
git init
git add .
git commit -m "JobBot web"
git branch -M main
git remote add origin https://github.com/<you>/jobbot-web.git
git push -u origin main
```
Make the repository **private** (it's your personal tool). `.env*` files are git-ignored.

### 2. Import in Vercel
1. In <https://vercel.com/new>, import the repository. The framework is detected as Next.js.
2. Before deploying, go to **Storage** (or Marketplace), choose **Neon Postgres**, then **Create** and **Connect** to the project. This adds `DATABASE_URL`.
3. Add the remaining environment variables from `.env.example`. You can generate the three secrets with:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
   Run it three times, once each for `SESSION_SECRET`, `CRON_SECRET` and `TELEGRAM_WEBHOOK_SECRET`.
4. Deploy, then set `APP_URL` to the deployment URL (e.g. `https://jobbot-web.vercel.app`) and redeploy.

### 3. Create the tables
Copy `DATABASE_URL` from Vercel (Storage → your DB → `.env.local` tab) into a local `.env.local`, then run:
```
npm install
npm run db:migrate
```

### 4. Keys you need
| Variable | Where |
|---|---|
| `GROQ_API_KEY` | <https://console.groq.com/keys> |
| `SERPAPI_KEY` | <https://serpapi.com>. The free plan has a small monthly search quota. Each hunt uses `MAX_QUERIES` searches. |
| `TAVILY_API_KEY` | <https://tavily.com> (optional) |
| `EMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | Gmail with 2-Step Verification → <https://myaccount.google.com/apppasswords> |
| `TELEGRAM_BOT_TOKEN`, `OWNER_CHAT_ID` | @BotFather; your chat ID (the desktop bot printed it) |

### 5. Connect Telegram
1. **Stop the desktop Python bot first.** Telegram allows either polling or a webhook, not both.
2. In the dashboard, open **Profile & settings** and click **Connect Telegram webhook**.

### 6. Schedules
`vercel.json` runs two Vercel Cron jobs:
- the daily hunt at 04:00 UTC (08:00 Dubai);
- one inbox check a day.

The Hobby plan only allows daily crons, so `.github/workflows/inbox.yml` checks the inbox every 15 minutes. In GitHub, go to **Settings → Secrets and variables → Actions** and add `APP_URL` and `CRON_SECRET`. On the Pro plan you can instead change the inbox cron in `vercel.json` to `*/15 * * * *` and delete the workflow.

## Local development
```
npm install
cp .env.example .env.local   # fill in values (DATABASE_URL can be a Neon dev branch)
npm run db:migrate
npm run dev                  # http://localhost:3000
npm test                     # offline self-test with an in-memory Postgres
```

## Using it
1. Sign in, open **Profile & settings**, and upload your CV (PDF/DOCX). Adjust the roles, locations and exclude words there.
2. Click **Hunt now** on **Overview**, or wait for the daily run. Matches show up on **Jobs** and as Telegram cards.
3. On a job:
   - **Send** emails the employer directly (only when the post lists an email).
   - **Prepare** makes the tailored resume and cover letter. Download them on **Applications**, apply through the 🔗 links (LinkedIn, Indeed, Naukrigulf, …), then set the status to **applied**.
4. **Searches** shows every hunt and query. Click **View jobs** to see everything a hunt found, including skipped jobs and the reason each was skipped.
