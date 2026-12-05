# DoctorFix — Phone Repair CRM

Cloudflare Pages (static frontend) + one Pages Function (`/api`). Data lives in a Google Sheet, accessed through the Google Sheets API with a service account (no Apps Script, no Google libraries — the token is signed with Web Crypto). SMS goes through Arkesel.

## Features
- Repair jobs: device, IMEI, fault, accessories, passcode, quote, promised date, technician, warranty
- Status pipeline: Received → Diagnosing → Awaiting Parts → Repairing → Ready → Collected / Cancelled
- Auto SMS on job created, Ready (with balance due) and Collected (thank-you + warranty) — templates editable in Settings
- Manual SMS from any job or the SMS page, with a full log
- Payments (deposits, part payments), balances, printable job ticket (80mm receipt)
- Customers with repair history
- Parts stock: using a part on a job deducts stock and adds its cost to the job
- Dashboard: jobs in today, cash taken, month total, money owed, overdue and ready-for-pickup lists
- Two logins: **owner** (everything) and **staff** (no costs, no settings, can't delete payments)

## Setup

### 1. Google Sheet + service account
1. Create a blank Google Sheet. Copy its ID from the URL: `docs.google.com/spreadsheets/d/<THIS_PART>/edit`.
2. In [Google Cloud Console](https://console.cloud.google.com/): create a project → enable **Google Sheets API**.
3. IAM & Admin → Service Accounts → create one → Keys → Add key → JSON. Download it.
4. Share the Google Sheet with the service account's `client_email` as **Editor**.

The app creates all tabs and headers itself on first run.

### 2. Arkesel
Create an account at sms.arkesel.com, get your API key, and register a sender ID (max 11 characters).

### 3. Deploy on Cloudflare Pages
1. Push this repo to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick the repo.
3. Build settings: Framework preset **None**, build command **empty**, build output directory **`public`**.
4. Settings → Variables and Secrets — add everything from `.dev.vars.example` (use **Secret** type for keys/passwords):
   - `GOOGLE_SHEET_ID`
   - `GOOGLE_CLIENT_EMAIL` — `client_email` from the JSON key
   - `GOOGLE_PRIVATE_KEY` — `private_key` from the JSON key (paste as-is, including `\n`)
   - `OWNER_PASSWORD`, `STAFF_PASSWORD`
   - `SESSION_SECRET` — any long random string
   - `ARKESEL_API_KEY`, `SMS_SENDER_ID`
5. Deployments → Retry deployment (variables only apply to new deployments). Open the site, log in with the owner password, then set shop name, phone and SMS templates in **Settings**.

## Local dev
```bash
npm install
cp .dev.vars.example .dev.vars   # fill it in
npm run dev                      # wrangler pages dev public
```

## Structure
```
functions/api/index.js  Pages Function: API router (POST /api { action, ... })
lib/sheets.js           Google Sheets data layer + schema + service-account auth
lib/auth.js             Password login, signed session tokens
lib/sms.js              Arkesel SMS + phone normalisation (0244… → 233244…)
lib/env.js              Per-request env holder
wrangler.toml           Cloudflare Pages config
public/               Frontend (index.html, app.js, styles.css)
```

## Sheet tabs
Customers · Repairs · Payments · Parts · PartUsage · SmsLog · Settings — don't rename columns; you can read and filter the data freely in Sheets.
