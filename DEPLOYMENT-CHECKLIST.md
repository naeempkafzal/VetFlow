# Deployment preflight and post-deploy checks

## Before deployment

From the branch prepared for review, with a clean dependency install:

```bash
npm ci
npm run check
npm run build
npm audit
npm run test:config
npm run test:pg
npm run test:migration
npm run test:backup-restore
npm run preflight:deploy
```

`preflight:deploy` runs with production-equivalent variables loaded. It validates configuration and the presence of `psql`, `pg_dump`, `pg_restore`, and `curl`; it does not mutate a production database or configure the provider.

Manual provider checks before routing traffic:

- [ ] Confirm the selected release commit is on the reviewed feature branch; `main` remains the production-only baseline until an explicitly approved merge.
- [ ] Set `AUTH_MODE=required` unless the client has explicitly approved a documented pilot exception. `optional` permits anonymous API/data access; `token` shares one credential.
- [ ] Confirm production `DATABASE_URL` targets the intended managed PostgreSQL DB, TLS/network access and pool limits; keep it private.
- [ ] Store `SESSION_SECRET` and database credentials in the host's protected secret manager, not in frontend/build variables. Set `NODE_ENV=production`.
- [ ] For a new database, run `npm run db:init`; run `npm run operator:create` before starting required mode. Provision an individual account for each authorized operator.
- [ ] Configure exact HTTPS `CLIENT_URL` origins only when cross-origin; same-origin may leave it blank. Do not use `*`.
- [ ] Take and verify a pre-deploy backup. Confirm provider migration/rollback procedure and owner.
- [ ] Deploy built server and client with TLS termination/proxy configured; the app trusts one proxy hop. Verify the host overwrites/sanitizes forwarded-IP headers, preserves `Set-Cookie`, and routes API requests to the server.
- [ ] Inspect startup logs for schema-init/migration success and confirm there is no in-memory production mode.
- [ ] Run the smoke test below and the client UAT pack; do not open public access until all critical failures are resolved.

## Post-deployment smoke test

Set `BASE_URL`, `AUTH_MODE`, `SMOKE_ALLOWED_ORIGIN`, and `SMOKE_DENIED_ORIGIN` in a protected environment. For `required` or `optional`, also supply `SMOKE_USERNAME` and `SMOKE_PASSWORD`; for explicit `token` mode, supply `VETFLOW_ADMIN_TOKEN`. Never place passwords or tokens in command arguments, source files, tickets or shell history. `SMOKE_ALLOWED_ORIGIN` must equal a configured origin; `SMOKE_DENIED_ORIGIN` must be a distinct origin you control for the check.

```bash
npm run smoke:deploy
```

The script tests HTTPS-only base URL, health/PostgreSQL/auth mode, allowed/denied CORS behavior, baseline browser security headers, HSTS, configured login, Secure/HttpOnly/SameSite=Lax cookie flags, authenticated records, mode-correct anonymous behavior, JSON 404, and logout behavior. It does not create or modify clinic data.

Expected anonymous behavior is HTTP 401 JSON in `required` and `token` modes; `optional` mode deliberately returns data without a session and must not be used with private production records.

Equivalent basic curl checks (replace only the public URL/origin values; use the script for auth/cookie assertions):

```bash
curl -fsS -D - "$BASE_URL/api/health"
curl -sS -D - -o /dev/null -H "Origin: $SMOKE_ALLOWED_ORIGIN" "$BASE_URL/api/health"
curl -sS -D - -o /dev/null -H "Origin: $SMOKE_DENIED_ORIGIN" "$BASE_URL/api/health"
curl -sS -D - "$BASE_URL/api/not-a-real-route"
```

Expected: health is HTTP 200 JSON with `status=ok`, `mode=postgres` and the configured `authMode`; only the approved origin receives `Access-Control-Allow-Origin`; HTTPS responses include HSTS and baseline headers; an unknown API path returns JSON 404. The auth and logout checks are mandatory through `npm run smoke:deploy`.

## Logs and response handling

Application logs currently include method, API path, status and elapsed milliseconds, and startup catches failures with a non-zero exit. They are not a structured audit log and do not provide per-operator audit events. Account roles are stored/displayed but route-level permission enforcement is not implemented. Ensure provider log retention/access policies and alerts are configured; do not log secrets, complete connection URLs, passwords, payment data, or unnecessary owner details.
