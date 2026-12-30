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
| **Symptom Checker** | Knowledge-based diagnosis over a local disease database (FMD, HS, LSD, rabies, mastitis…), species-specific symptom lists |
| **Tools** | AMR assessment scoring, farm productivity calculator, pet welfare scoring |

**Automation engine:** on boot (and every 24 h) the server drafts:
- vet-facing alerts — vaccinations due within 7 days, low-stock warnings — surfaced on the dashboard
- owner-facing WhatsApp drafts — *"booster due"*, *"appointment reminder"* and — new — *"payment nudge"* for unpaid/partial balances — in the clinic's configured language, ready to send from the Messages page

## Quick start

```bash
npm install
npm run dev        # development (Vite HMR + API on :5000)
```

Zero configuration: without a database the app runs in **in-memory demo mode** with realistic seed data, so every feature is testable immediately.

### Production

```bash
npm run build      # builds the client to dist/
npm run start      # serves the built app + API on :5000
```

### PostgreSQL (persistent)

```bash
export DATABASE_URL=postgres://user:pass@host:5432/vetflow
npm run db:init    # apply the schema (also applied automatically on boot if missing)
npm run start
```

The app probes the database at boot: unreachable or non-PostgreSQL URLs fall back to in-memory mode instead of crashing. An empty database gets the schema created automatically, and **an existing database from an older VetFlow version is upgraded in place** with idempotent migrations (new tables/columns are added; existing data is untouched).

## Testing

```bash
npm run start &            # or npm run dev
npm run test:api           # 161 end-to-end API checks covering the P0 core loop,
                           # P1 stock/ledger guarantees and P2 analytics/AMR/outbreaks
npm run test:pg            # the full suite against a real embedded PostgreSQL, twice
                           # (fresh-db auto-schema + migration idempotency)
```

The suite is data-driven and re-runnable: it verifies the complete core loop — create owner/animal → log visit & vaccine via protocol → conflict-checked appointment → invoice with partial/unpaid balance → payment nudge draft → mark sent → dashboard counts — plus stock auto-deduction (100 − 2×3 = 94, never re-deducted), settle/reopen/void reversibility, AMR flagging on repeat antibiotics, outbreak filters/advisory and the monthly analytics export matching ledger totals.

## API

All endpoints under `/api`:

- `GET /api/health` — status + active storage mode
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

Environment variables (all optional):

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL connection string; otherwise in-memory demo mode |
| `VETFLOW_MESSAGE_LANG` | `URDU_SCRIPT` | Language mode for owner messages: `URDU_SCRIPT`, `ROMAN_URDU` or `ENGLISH` |
| `VETFLOW_CLINIC_NAME` | `VetFlow` | Clinic name used in message templates and advisories |
| `AMR_WINDOW_DAYS` | `30` | Window for the repeat-antibiotic (AMR) flag |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_FROM` | — | Enable automatic WhatsApp sending |

## WhatsApp owner reminders

Works out of the box: every draft in **Messages** has a *Send on WhatsApp* button that opens WhatsApp with the owner's number and the message pre-filled (wa.me deep link) — no account, no cost. Bills additionally offer *Share receipt*, a formatted text receipt (items, totals, Rx, payment options) built from the same data as the printed invoice.

Optional automatic sending (no button taps): create a Twilio account with WhatsApp enabled, get the sender number approved, then set the `TWILIO_*` variables above. Once configured, *Auto-send* buttons appear and `POST /api/messages/:id/send` delivers directly.

## Deployment

### Vercel

`api/index.ts` is the serverless bridge — `vercel.json` rewrites `/api/(.*)` to it; the SPA is served from `dist/`. Set `DATABASE_URL` (e.g. Neon) in the project env.

### Render / Railway / Replit

Use `npm run build` + `npm run start`. `.replit` is preconfigured.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS · Radix UI/shadcn · Express · Drizzle ORM · PostgreSQL (pg) · Zod validation
