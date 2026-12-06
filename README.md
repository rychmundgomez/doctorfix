# DoctorFix CRM

Repair-shop CRM for DoctorFix Instant Phone Repairs. Cloudflare Pages (static frontend, no build step) + one Pages Function (`/api`). Data lives in a Google Sheet through the Sheets REST API with a service account (token signed with Web Crypto; no Apps Script, no Google SDK). SMS goes through Arkesel.

## Modules
Dashboard · Orders (5-step intake, status workflow, timeline, receipt and job-sheet printing) · Customers · Technicians · Payments (append-only ledger, refunds) · Inventory (movement ledger, low-stock alerts) · Expenses · Reports (sales, repairs, financial, inventory, CSV and print) · Messages (SMS log, retry) · Settings (business, SMS templates, receipt terms, staff accounts) · global search (Ctrl/⌘ K) · activity log.

## Roles
| Role | Can |
|---|---|
| admin | everything, including settings, users, deleting expenses, reopening collected orders |
| manager | orders, customers, payments, refunds, technicians, inventory, expenses, reports, SMS; settings read-only |
| technician | only jobs assigned to them: update status, add diagnosis/notes, use parts. No prices, payments or phone numbers |

Permissions are enforced on the server (`lib/constants.js` → `PERMISSIONS`, checked in `functions/api/index.js`), not just hidden in the UI.

## Setup
1. **Google Sheet**: create a blank sheet, copy its ID from the URL (`/d/<ID>/edit`).
2. **Service account**: Google Cloud Console → enable *Google Sheets API* → IAM → Service Accounts → create → Keys → JSON. Share the sheet with the `client_email` as **Editor**. Tabs and headers are created on first run.
3. **Arkesel**: get an API key at sms.arkesel.com and register a sender ID (max 11 chars). Messages only send once the sender ID is approved.
4. **Admin password hash**: `npm run hash -- "a strong password"` and copy the output into `ADMIN_PASSWORD_HASH`.
5. **Cloudflare Pages**: connect this repo. Build command: none. Output directory: `public`. Add the variables from `.dev.vars.example` as Secrets, then deploy. Other staff accounts are created in Settings → Team.

## Local
```
npm install
npm test          # 13 API tests against a fake Google Sheet / Arkesel
npm run preview   # UI with demo data, no credentials needed: http://localhost:8788  (owner / OwnerPass123)
npm run dev       # real wrangler dev server, needs .dev.vars
```

## Definitions used in reports
- **Invoiced** = value of orders received in the period, cancelled excluded.
- **Collected** = payments received minus refunds, by payment date.
- **Profit** = Collected − Expenses. Cash-basis estimate; it does not value parts still in stock.
- Order total = workmanship + every charge added to the order (parts at selling price, extra labour, other). Balance = total − paid. Payment status (Unpaid / Partially Paid / Fully Paid / Refunded) is always computed from the ledger.
- Times use Africa/Accra (UTC+0).

## Design notes and assumptions
- Google Sheets has no transactions, so: payments, stock movements, status history, SMS and activity logs are append-only; orders use a version check (409 on conflict); order creation uses an idempotency key and re-checks reference uniqueness. Fine for one shop; at several staff creating orders in the same second, move to a real database.
- Sheets API quota is about 60 reads per minute per user. Each request batches its reads, but a very busy shop should plan a database later.
- Sign-in: each account uses either a password (8 to 12 characters) or a PIN (4 to 6 digits). Admins can edit any account and reset its password or PIN; staff can change their own. The first time the built-in admin is edited in Settings it is copied into the USERS sheet with the same password, after which Cloudflare's `ADMIN_PASSWORD_HASH` is no longer used for that login (to recover, delete that row in the USERS tab).
- Secrets: PBKDF2-SHA256, 100k iterations (the Workers maximum). Sessions: signed HttpOnly SameSite=Strict cookie, 12 h sliding. Five wrong passwords lock the account for 15 minutes.
- SMS templates use "GHS" instead of "GH₵" so messages stay single-part GSM-7 (160 characters).
- Auto SMS never blocks an action; failures are logged and can be retried from Messages.
