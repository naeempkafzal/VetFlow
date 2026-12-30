# VetFlow 🏥

A veterinary practice management system built for veterinarians in Pakistan — covering livestock (cows, buffaloes, goats) and pets (dogs, cats). Bilingual English/اردو interface with RTL support.

## Features

| Module | What it does |
|---|---|
| **Dashboard** | Live operational stats (animals, today's appointments, overdue vaccinations, low stock) plus an alerts panel fed by the automation engine |
| **Records** | Register animals and record full medical visit histories (symptoms, diagnosis, treatment, medications, vet) |
| **Vaccinations** | Track shots administered, next-due dates and PVMC compliance; `GET /api/vaccinations/due-soon` powers the reminder job |
| **Inventory** | Stock management with low-stock alerts, deduction and consumption forecasting (predicted depletion date) |
| **Appointments** | Calendar-based booking with status updates (scheduled / completed / cancelled) |
| **Outbreaks** | Disease outbreak reporting with geo coordinates, province and status (active / contained / resolved) |
| **Analytics** | Productivity loss per animal, financial loss totals and AMR risk watchlist |
| **Symptom Checker** | Knowledge-based diagnosis over a local disease database (FMD, HS, LSD, rabies, mastitis…), species-specific symptom lists |
| **Tools** | AMR assessment scoring, farm productivity calculator, pet welfare scoring |

**Automation engine:** on boot (and every 24 h) the server creates reminders for vaccinations due within the next 7 days and low-stock alerts when inventory crosses its threshold — all surfaced in the dashboard alerts panel.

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

The app probes the database at boot: unreachable or non-PostgreSQL URLs fall back to in-memory mode instead of crashing, and an empty database gets the schema created automatically.

## Testing

```bash
npm run start &            # or npm run dev
npm run test:api           # 53 end-to-end API checks (works in both modes)
npm run test:pg            # full suite against a real embedded PostgreSQL, twice
                           # (fresh-db auto-schema + schema idempotency)
```

## API

All endpoints under `/api`:

- `GET /api/health` — status + active storage mode
- `GET|POST /api/records`, `GET /api/records/:id` — animals (alias: `/api/animals`)
- `GET|POST /api/visit-records` — medical visits (`?animalId=` filter)
- `GET|POST /api/vaccinations`, `GET /api/vaccinations/due-soon?days=7`
- `GET|POST /api/inventory`, `GET /api/inventory/forecast/:id`, `POST /api/inventory/deduct/:id`
- `GET|POST /api/appointments`, `PATCH /api/appointments/:id/status`
- `GET|POST /api/outbreaks`, `PATCH /api/outbreaks/:id/status`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`

## Deployment

### Vercel

`api/index.ts` is the serverless bridge — `vercel.json` rewrites `/api/(.*)` to it; the SPA is served from `dist/`. Set `DATABASE_URL` (e.g. Neon) in the project env.

### Render / Railway / Replit

Use `npm run build` + `npm run start`. `.replit` is preconfigured.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS · Radix UI/shadcn · Express · Drizzle ORM · PostgreSQL (pg) · Zod validation
