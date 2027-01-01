# VetFlow 🏥

A veterinary practice management system built for veterinarians in Pakistan — covering livestock (cows, buffaloes, goats) and pets (dogs, cats). Bilingual English/اردو interface with RTL support.

## Features

| Module | What it does |
|---|---|
| **Dashboard** | Live KPI cards (animals, today's appointments, overdue vaccinations, low stock, payments due) — every card deep-links to its pre-filtered queue — plus an alerts panel fed by the automation engine |
| **Owners & Records** | Owners and animals are separate records linked 1-to-many (one owner, many animals). Intake captures species/breed/age, **weight + unit**, **prior history / last vaccine date**. Visits support **photo/PDF attachments** (lab reports, X-rays), and each visit has a one-click *Book follow-up* appointment button. Search by owner phone/name or animal name |
| **Vaccinations** | Record shots against **reusable protocol templates** (puppy series intervals + annual boosters — 5 seeded defaults) that auto-compute the next due date. Overdue/due-soon badges and a shareable **vaccination certificate/summary** per animal for WhatsApp |
| **Appointments** | Conflict-checked booking: overlapping slots return a warning with the clashing bookings and a *Book anyway* option. Visit modes (clinic / home visit), durations, day filtering. Follow-ups spawn pre-filled from a visit |
| **Billing** | A real ledger: **PAID / PARTIAL / UNPAID / VOIDED** from `total` + `paid` + `balance due`, sequential `VF-XXXX` bill numbers, partial payments with **method** (cash, JazzCash, Easypaisa, Raast, card, bank), Rx/dosing instructions on the invoice, clinic **payment details** (JazzCash/Easypaisa/IBAN) printed on the footer, and a text **receipt shareable on WhatsApp** — no screenshots needed |
| **Owner Messages** | WhatsApp outbox with **event-typed templates** (vaccination / appointment / payment nudge), each rendered fully in ONE language mode — اردو, Roman Urdu or English (never mixed). Payment nudges for unpaid/partial bills are drafted automatically. One-tap wa.me sending, or full auto-send via Twilio |
| **Inventory** | Stock linked to bill lines is **deducted automatically and exactly once** when the bill is saved (quantity × conversion factor, clamped at zero, low-stock alert raised in the same transaction). Manual deduction remains for breakage/expiry. Consumption forecasting (predicted depletion date) |
| **Outbreaks** | Disease outbreak reporting with status/locality/recency filters and a **Copy/Share advisory** formatter that produces a ready-to-send WhatsApp client advisory in any language mode |
| **Analytics** | Monthly ledger with an explicit, documented formula (billed = Σ totals of non-voided bills; collected = Σ paid; outstanding = Σ balances), a period selector and **CSV export**. Productivity/loss estimates with the formula shown. AMR watchlist backed by the repeat-antibiotic flags |
| **AMR safety** | Every visit mentioning antibiotics is checked against the animal's history: a **second antibiotic visit within the configurable window raises a non-blocking ⚠️ flag** (on the visit response, the Records page and the Analytics watchlist) — never blocks saving |
| **Symptom Reference** | Local symptom information for common animal-health conditions; not a diagnostic or treatment tool |
| **Tools** | AMR antibiotic-mention review, non-scored welfare observation checklist, and farm calculator with user-entered assumptions |

**Automation engine:** on boot (and every 24 h) the server drafts:
- vet-facing alerts — vaccinations due within 7 days, low-stock warnings — surfaced on the dashboard
- owner-facing WhatsApp drafts — *"booster due"*, *"appointment reminder"* and — new — *"payment nudge"* for unpaid/partial balances — in the clinic's configured language, ready to send from the Messages page

## Quick start

```bash
npm ci
npm run operator:bootstrap
npm run dev        # .env.example selects optional anonymous demo mode (Vite + API on :5000)
```

The generated `.env` template selects `AUTH_MODE=optional` for a local, in-memory demo: requests may be anonymous and data is volatile. This is not private and is not suitable for production. The server defaults to `AUTH_MODE=required` if the flag is omitted.

### Production

```bash
npm run operator:bootstrap
# Configure AUTH_MODE=required, DATABASE_URL and SESSION_SECRET in the protected environment.
npm ci
npm run build
# For a new database, provision the first operator before starting the app:
npm run operator:create
npm run start      # serves the built app + API on :5000
```

### PostgreSQL (persistent)

```bash
export AUTH_MODE=required
export DATABASE_URL='<PostgreSQL URL from a protected secret store>'
# Generate SESSION_SECRET locally with: npm run operator:bootstrap
npm run db:init    # initialize a new database before the first account
npm run operator:create  # prompts for username, display name, role and hidden password
npm run start
```

In production the app requires PostgreSQL and fails startup if it is not configured or cannot be initialized; it will not silently fall back to volatile storage. Schema initialization/migrations run transactionally during startup. Back up the database before deploying schema changes and verify the app's startup logs before routing traffic.

## Testing

```bash
npm run start &            # explicitly set AUTH_MODE=token and a test-only VETFLOW_ADMIN_TOKEN
AUTH_MODE=token VETFLOW_ADMIN_TOKEN="$VETFLOW_ADMIN_TOKEN" npm run test:api
npm run test:pg            # full API suite twice, plus account/optional/token auth checks
npm run test:migration     # historical-schema upgrade and second-boot idempotency test
npm run test:config        # required/invalid production configuration cases
npm run test:backup-restore # isolated backup/checksum/restore safety drill
```

The suite is data-driven and re-runnable: it verifies the complete core loop — create owner/animal → log visit & vaccine via protocol → conflict-checked appointment → invoice with partial/unpaid balance → payment nudge draft → mark sent → dashboard counts — plus stock auto-deduction (100 − 2×3 = 94, never re-deducted), settle/reopen/void reversibility, AMR flagging on repeat antibiotics, outbreak filters/advisory and the monthly analytics export matching ledger totals.

## API

All endpoints under `/api`:

- `GET /api/health` — status + active storage and auth modes
- `GET|POST /api/owners`, `GET /api/owners/:id` — owners with animal counts and running balance; creating reuses an existing owner when the phone matches
- `GET|POST /api/records`, `GET /api/records/:id`, `GET /api/records/amr-flags`, `GET /api/records/:id/amr` — animals (alias: `/api/animals`); intake accepts `ownerId` or `ownerName` (+ phone/area), `weight`+`weightUnit`, `priorHistory`, `lastVaccineDate`
- `GET|POST /api/visit-records` (`?animalId=`), `GET /api/visit-records/:id` — medical visits; the POST response carries a non-blocking `amrWarning` on repeat antibiotic use
- `POST|GET /api/visit-records/:id/attachments` — lab reports / X-rays as data URLs (~5 MB each)
- `GET|POST /api/vaccinations`, `GET /api/vaccinations/due-soon?days=7`, `GET /api/vaccinations/protocols` — POST with `protocolId` + `doseNumber` auto-computes the next due date
- `GET|POST /api/inventory`, `GET /api/inventory/forecast/:id`, `POST /api/inventory/deduct/:id`
- `GET|POST /api/appointments` (`?date=`), `PATCH /api/appointments/:id/status` — POST returns **409** with the conflicting bookings unless `force: true`; accepts `visitMode` (CLINIC/HOME_VISIT) and `durationMinutes`
- `GET|POST /api/billings`, `GET /api/billings/:id`, `PATCH /api/billings/:id/status` (paid/unpaid/void), `PATCH /api/billings/:id/payment` — `?status=due` = unpaid + partial; items accept `inventoryItemId` + `unitFactor` for automatic stock deduction inside the same transaction
- `GET|POST /api/messages`, `PATCH /api/messages/:id/sent`, `POST /api/messages/:id/send`, `GET /api/messages/config` — POST with `billId` drafts a payment nudge; templates render per `languageMode`
- `GET|POST /api/outbreaks` (`?status=`, `?locality=`, `?days=`), `PATCH /api/outbreaks/:id/status`, `GET /api/outbreaks/:id/advisory?lang=` — share-ready advisory text
- `GET /api/analytics/monthly?months=12` — monthly ledger rows + totals (documented definitions)
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`

## Configuration

`npm run operator:bootstrap` creates a local `.env` and generated `SESSION_SECRET`; it refuses to overwrite an existing file. It generates a shared token only if the template explicitly selects `AUTH_MODE=token`. Production additionally requires `DATABASE_URL`, a unique `SESSION_SECRET`, and exact HTTPS origins if cross-origin. For `required` mode, create the initial operator before launching the service; the CLI prompts for the password without echoing it. Keep all real values in the protected `.env` or provider secret manager, never in Git or frontend build variables.

| Variable | Default | Purpose |
|---|---|---|
| `AUTH_MODE` | `required` if omitted; `.env.example` selects `optional` for local demo | `required`: individual accounts and session required; `optional`: account login plus anonymous API access; `token`: explicitly selected legacy shared-token mode |
| `VETFLOW_ADMIN_TOKEN` | blank | Used only with `AUTH_MODE=token`; minimum 32 visible-ASCII characters |
| `SESSION_SECRET` | random per process in development | Session signing secret; required in production (minimum 64 visible-ASCII characters) |
| `DATABASE_URL` | — | PostgreSQL connection string; required in production and in `AUTH_MODE=required`; optional only for the non-private optional demo |
| `CLIENT_URL` | same-origin only | Optional comma-separated allowed frontend origins for credentialed cross-origin requests |
| `VETFLOW_MESSAGE_LANG` | `URDU_SCRIPT` | Language mode for owner messages: `URDU_SCRIPT`, `ROMAN_URDU` or `ENGLISH` |
| `VETFLOW_CLINIC_NAME` | blank | Optional client-approved clinic identity used in messages; VetFlow is the product name, not a clinic identity |
| `AMR_WINDOW_DAYS` | `30` | Window for the repeat-antibiotic (AMR) flag |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_FROM` | — | Enable automatic WhatsApp sending |

Account mode supports individual username/password login, server-side sessions, logout, password reset, account disable, and session-version invalidation. Passwords are stored as salted Node `scrypt` hashes; login failures use generic errors and a 15-minute PostgreSQL-shared IP/account throttle (10 per IP/account pair; 50 per IP). Roles are stored and included in session identity, but route-level role authorization, MFA, and per-operator audit events are **not implemented**. `AUTH_MODE=optional` intentionally exposes the API to anonymous clients; `AUTH_MODE=token` retains one shared credential with no per-person revocation. See [operator access](OPERATIONS-ACCESS.md) and [UAT sign-off](UAT-SIGNOFF.md).

Operational runbooks: [backup and restore](BACKUP-RESTORE.md), [deployment checklist](DEPLOYMENT-CHECKLIST.md), and [client UAT sign-off](UAT-SIGNOFF.md).

## WhatsApp owner reminders

Works out of the box: every draft in **Messages** has a *Send on WhatsApp* button that opens WhatsApp with the owner's number and the message pre-filled (wa.me deep link) — no account, no cost. Bills additionally offer *Share receipt*, a formatted text receipt (items, totals, Rx, payment options) built from the same data as the printed invoice.

Optional automatic sending (no button taps): create a Twilio account with WhatsApp enabled, get the sender number approved, then set the `TWILIO_*` variables above. Once configured, *Auto-send* buttons appear and `POST /api/messages/:id/send` delivers directly.

## Deployment

### Vercel

`server/vercel.ts` is the serverless entry source — `npm run build:api` bundles it (with the whole `server/**` + `shared/**` graph) into a self-contained `api/index.js` at deploy time, because Vercel's Node ESM runtime cannot resolve the extensionless imports or `@shared/*` aliases a per-file build would leave behind; `vercel.json` rewrites `/api/(.*)` to it and the SPA is served from `dist/`. Set `AUTH_MODE=required`, `DATABASE_URL`, and `SESSION_SECRET` in project secrets; provision an operator account before routing traffic. `VETFLOW_ADMIN_TOKEN` is required only if deliberately choosing `AUTH_MODE=token`. Set `CLIENT_URL` if the browser client uses another origin. Confirm database-backed session persistence and login throttling with deployment UAT before production traffic.

**Preview first boot:** until the first operator account exists (or while the database is unreachable / configuration is invalid) every `/api/*` request returns a JSON 503 whose `detail` states the exact reason (e.g. "AUTH_MODE=required has no active operator account…"). The failure is retried on every request, so after provisioning the operator against the Preview database (`DATABASE_URL='<preview DB>' npm run operator:create` from a trusted machine) the running deployment recovers on the next request — no redeploy needed. TLS to hosted PostgreSQL (Neon etc.) is enabled automatically for non-local hosts, so the connection string does not need `sslmode=require`.

### Render / Railway / Replit

Use `npm run build` + `npm run start`; configure `AUTH_MODE=required`, `DATABASE_URL`, and `SESSION_SECRET` in the platform's secret manager and provision the initial operator account. `.replit` is preconfigured for development, not a substitute for production secrets or persistent storage.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS · Radix UI/shadcn · Express · Drizzle ORM · PostgreSQL (pg) · Zod validation
