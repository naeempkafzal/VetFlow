# Operator access and credential handover

## Authentication modes

Set `AUTH_MODE` in the server environment; the browser cannot change the server's enforcement policy.

| Mode | Behavior | Appropriate use |
|---|---|---|
| `required` | Individual PostgreSQL-backed account and session required for API access. This is the default if the variable is omitted and the recommended production setting. Startup fails without a reachable database and at least one active account. | Production, after the designated operator is provisioned. |
| `optional` | Individual account login is available, but API routes also accept anonymous requests. No password/session is needed to use the data API. | Local demo or a deliberately public, non-sensitive pilot only. Do not treat it as private. |
| `token` | The legacy single shared token is required. `VETFLOW_ADMIN_TOKEN` is accepted only in this mode. | Explicitly approved short-lived/trusted pilot only; individual attribution and revocation are unavailable. |

`AUTH_MODE=optional` means anonymous data access is intentionally enabled. It is not “login optional but still protected.” VetFlow stores role labels (`admin`, `veterinarian`, `reception`, `billing`, `inventory`, `read_only`) in account records and sessions, but **does not enforce role-based permissions on API routes**. All authenticated accounts currently have the same application API access. Do not present the labels as least-privilege controls. MFA, per-operator audit events and user-management screens are not implemented.

## First operator account

The account CLI uses `DATABASE_URL` from the protected environment or local `.env`. It can create the `app_users` table if it is not present; application schema migration still runs on app boot. For a new database, the predictable sequence is:

```bash
npm ci
AUTH_MODE=required npm run operator:bootstrap
# Set DATABASE_URL in .env/protected environment; the command generated SESSION_SECRET.
npm run db:init
npm run operator:create
npm run operator:list
```

The checked-in template defaults to `optional` for a non-private local demo. Choose `required` explicitly for a protected deployment as above. A shared token is generated only when explicitly selected, for example `AUTH_MODE=token npm run operator:bootstrap`; do not use that mode for real clinic records.

`operator:create` prompts for username, display name and role, then prompts twice for a password without echoing it. Password must be 12-1024 UTF-8 bytes. The first active account must have the `admin` label. Passwords are stored as individual salted scrypt hashes; there is no default account or public self-registration. Run `npm run start` only after the first account exists in `required` mode.

For a deployment host without an interactive shell, run the CLI from a trusted workstation with the same protected PostgreSQL connection, or use the platform's secure one-off command facility. Do not put passwords in command arguments, source files, build variables, tickets, chat or shell history. Do not print the protected environment.

The label `admin` does not grant special API permissions; account lifecycle operations are performed by an operator who already has database credentials. Keep those credentials more restricted than the application runtime role where the host supports separate DB roles.

## Account lifecycle and revocation

From a trusted shell with the intended environment and repository dependencies:

```bash
npm run operator:list
npm run operator:create
npm run operator:reset
npm run operator:disable
```

Reset asks for the target username and a new hidden password. It increments that account's `session_version`, so existing account sessions stop working on their next API request. Disable marks the account inactive and also increments its session version; the CLI refuses to disable the final active account or final account labelled `admin`. A disabled account cannot log in. Re-enable is not exposed by this CLI; have an authorized database operator explicitly review and update the row, or create a replacement account.

`operator:rotate` rotates the local `SESSION_SECRET`, and rotates `VETFLOW_ADMIN_TOKEN` only in explicit token mode. For production, update the host secret manager and roll/restart every instance. Rotating the session secret invalidates signed cookies; `operator:reset`/`disable` revoke just that account's sessions on the next request. Shared-token sessions in `token` mode still require a global session-table clear for per-environment revocation:

```sql
TRUNCATE TABLE "session";
```

Confirm the database and table before running the statement; it logs out all sessions in that database. Legacy boolean-only sessions are not accepted as account sessions in `required` mode.

## Login protections and operating limits

Account and token sign-in attempts share a 15-minute throttle: at most 10 attempts per source-IP/account pair and 50 attempts per source IP. Further attempts receive HTTP 429 and `Retry-After`. With PostgreSQL, hashed throttle keys and counters are database-backed so instances share limits; the optional/no-database demo uses a bounded in-process fallback. The application trusts one reverse-proxy hop for `req.ip`; configure the host proxy to overwrite/sanitize forwarded-IP headers and do not expose the process directly around that proxy. Rate limits are not a substitute for MFA or a WAF.

Unknown username and incorrect password return the same generic 401 message. Database/session faults return a generic temporary-unavailable message; diagnostic details stay server-side. The login UI has no account creation or password recovery flow: use the CLI reset process.

## Production secret-manager template

Set only the auth-specific values that match the chosen mode; set all secrets using the provider's protected secret interface.

```text
NODE_ENV=production
AUTH_MODE=required
DATABASE_URL=<PostgreSQL URL for the intended production database>
SESSION_SECRET=<unique generated value, >=64 visible-ASCII characters>
CLIENT_URL=<exact comma-separated HTTPS browser origins, or blank for same-origin>
```

For the explicit legacy mode only:

```text
AUTH_MODE=token
VETFLOW_ADMIN_TOKEN=<unique generated value, >=32 visible-ASCII characters>
```

Do not set `VETFLOW_ADMIN_TOKEN` in account modes; startup rejects it outside explicit token mode. `optional` is a deliberate public-data exposure choice and is not recommended for real client or patient records. Other service settings are described in `.env.example`.

## Handover checklist

- [ ] Production has `AUTH_MODE=required`, a reachable PostgreSQL database, a unique session secret, and at least one provisioned operator account.
- [ ] Each operator receives their own username/password through an approved secure channel; the client understands role labels do not restrict endpoints.
- [ ] Reset, disable, and lost-session procedures have a named owner.
- [ ] The host reverse proxy sanitizes forwarded-IP headers; HTTPS and cookie attributes have been checked on the deployed URL.
- [ ] `optional` or `token` mode, if chosen instead, has explicit written acceptance of the anonymous-access or shared-credential trade-off.
- [ ] MFA, permission enforcement, UI account management and per-operator audit requirements are either accepted as limitations or tracked as launch blockers.
