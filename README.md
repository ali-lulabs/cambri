# Service Desk: after-sales returns tracker (MVP)

Tracks a faulty unit from a retailer's store to the plant and back:

**Store rep logs complaint → Support approves or rejects → pickup slip (PDF + QR) → collected → received at plant → repaired or replaced → return slip → delivered.**

Every step records who did it and when.

| Role | Where | Can do |
|---|---|---|
| Store rep | `/rep` (phone) | Log complaints for their store, follow progress |
| Area rep | `/support` | Covers stores assigned by a manager (one area rep per store). Logs tickets for those stores, approves or rejects, sets warranty and charge, records payment |
| Support | `/support` | In-house plant team. Sees all stores; assigns dispatchers, prints slips, records pickup, repair or replacement, and return |
| Manager | everywhere, `/manager`, `/admin` | Everything, including the dashboard and user, store, product and dispatcher admin. Reviews tickets for stores without an area rep |
| Anyone with a slip | `/verify/<token>` | Scan the QR code to check the slip is genuine and see its live status |

Stack: Next.js 15, Supabase (Postgres, Auth, row-level security), Netlify.

## Run the app

Live site: **https://national-comfort-service.netlify.app**. The database is the hosted Supabase project `vnebnxzofwjnmenkzzom` (US East, N. Virginia), with every file in [`supabase/migrations/`](supabase/migrations/) applied in order. There is no local database.

Requires Node 20+.

```bash
npm install
cp .env.example .env.local  # project URL, publishable key, service-role key
npm run seed                # one-time: demo stores, products, dispatchers, users, sample tickets
npm run dev                 # http://localhost:3000, connected to hosted Supabase
```

Demo logins (password `Demo1234!`):

- `rep.central@example.com`: store rep at HomeMax Central (also `rep.riverside@`, `rep.valuehub@`, `rep.north@`)
- `area.central@example.com`: area rep for HomeMax Central and Riverside (also `area.north@` for ValueHub Mall and MegaStore North)
- `support@example.com`: support (plant) team
- `manager@example.com`: manager

`npm run seed -- --reset` deletes all tickets and recreates the sample set.

## Deploy (Supabase + Netlify)

1. **Supabase:** put `SUPABASE_DB_URL` in `.env.local` and run `npm run migrate`. It applies every file in [`supabase/migrations/`](supabase/migrations/) that hasn't run yet and records it, so it is safe to run again (`npm run migrate -- --status` only lists what is pending). To change the database, add a new numbered file there; never edit one that has already been applied.
   Go to *Authentication → Sign In / Providers* and turn **off** "Allow new users to sign up". Only managers create accounts.
2. **Your team:** copy `scripts/team.example.json` to `scripts/team.json`, list each person with their role and extra permissions (and riders under `dispatchers`), then run `npm run team -- --dry-run` to preview and `npm run team` to apply. Each new login gets its own random password, saved to `team-accounts-<date>.pdf` in this folder for you to hand out (keep it private). It is safe to run again and never deletes anything. `team.json` and the PDFs are not committed.
   **Demo data instead:** put the project's URL, publishable key and service-role key in `.env.local`, then run `npm run seed`.
3. **Netlify:** merging into `mvp` deploys to production automatically through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). It runs lint and typecheck, then builds and deploys. It does **not** change the database: apply any new migration to the live database before merging the code that needs it (step 1, or paste the file into the Supabase SQL editor). It needs two GitHub repository secrets: `NETLIFY_AUTH_TOKEN` (a Netlify personal access token) and `NETLIFY_SITE_ID` (the site's Project ID).
   To deploy by hand from this folder instead (once: `npx netlify-cli login`, then `npx netlify-cli link`):
   ```
   npx netlify-cli deploy --build --prod
   ```
   Build settings come from `netlify.toml`. The site needs these environment variables (`npx netlify-cli env:list`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (secret; used only on the server for the admin "Add user" screen)
   - `NEXT_PUBLIC_COMPANY_NAME`: shown in the header and on slips
   - `NEXT_PUBLIC_APP_TIMEZONE`, e.g. `Asia/Karachi`. Servers run on UTC, so set this.
   - `NEXT_PUBLIC_SITE_URL=https://national-comfort-service.netlify.app`, the address slip QR codes open.
   - Optional: `NEXT_PUBLIC_SHOW_DEMO_LOGINS=false` hides the demo-account hint on the login page.
4. In Supabase *Authentication → URL Configuration*, set the Site URL to your Netlify URL.
5. New Netlify projects start **private**. After the first deploy, click *Make public* (Project configuration → Access & security → Project visibility).

## Demo script (about 5 minutes)

1. On a phone, sign in as **rep.central**. Tap **New complaint**, pick a microwave, enter a serial and fault, and submit.
2. On a laptop, sign in as **support**. The ticket is in **Needs review**. Approve it, assign a dispatcher, then **Open PDF** to show the pickup slip.
3. Scan the slip's QR code with the phone. The verify page confirms the slip and shows the dispatcher.
4. Click through **Collected → Received at plant → Replaced** (enter the new serial) **→ Assign return → Delivered**.
5. Back on the phone, the rep sees the full timeline.
6. Sign in as **manager** to show the dashboard, then **Admin** to add a store, dispatcher or user.

## How it works

- **Workflow rules live in the database.** The `transition_ticket()` function in the migration allows only valid next steps, requires a reason to reject, a dispatcher for pickups and returns, and a serial for replacements. It writes the audit event in the same transaction. A ticket can hold several products (`ticket_items`): each has its own serial number, fault, warranty, charge and result, while the ticket moves through the steps as one; `create_ticket()` saves a ticket and its products together. The UI calls it from [`app/actions/tickets.ts`](app/actions/tickets.ts).
- **Access control is row-level security.** Reps can only read and create tickets for their own store. Only support and managers can change tickets. Only managers can edit reference data, unless a manager gives a user single permissions (add/delete stores, assign area reps, add or activate/deactivate products, add product types) on Admin → Users. The **Review tickets** permission lets a support user or an area rep approve or reject tickets of every store and set warranty charges; store reps can't hold it. The **Edit tickets** permission lets anyone change the products, quantities and store manager name of tickets they can see, at any time; each edit is listed on the ticket's activity. The **Reopen tickets** permission lets someone send a rejected or delivered ticket back to review, with a reason; earlier steps stay on the activity.
- **Overdue:** the manager dashboard lists open tickets that have been open more than 7 days (counted from when they were logged or last reopened), oldest first.
- **Quantity:** each product line on a ticket has a quantity (one serial number per line). Out-of-warranty charges are entered per unit and multiplied by the quantity.
- **Passwords:** everyone can change their own password on the **Account** page (needs the current one; no email). Managers can set a new password for anyone on Admin → Users (**Set password**). There is no "forgot password" email: Supabase's free email only reaches members of the Supabase team, so that needs an email (SMTP) service first.
- **Slips** are generated on demand by [`app/api/tickets/[id]/slip/route.tsx`](app/api/tickets/[id]/slip/route.tsx) using [`lib/pdf/Slip.tsx`](lib/pdf/Slip.tsx). The QR code links to `NEXT_PUBLIC_SITE_URL/verify/<token>`, a public, read-only page backed by the `get_ticket_by_token()` function, which exposes only a few fields.

## Not in this MVP

Customer portal, email, SMS or WhatsApp notifications, dispatcher app and GPS, photo uploads, warranty and invoice checks, ERP integration, offline mode.
