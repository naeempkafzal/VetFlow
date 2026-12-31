# Readiness tracker

Local implementation and tests are complete on `chore/vetflow-handover-readiness`. Provider configuration and client acceptance remain open.

| Work item | Local result | Status | Manual gate for Naeem/client |
|---|---|---|---|
| Secrets/environment | `.env.example`, fail-fast validation, protected bootstrap/rotation; config suite 19/19 | **Waiting on manual input from Naeem** | Set real secrets, database URL, and exact origins in the provider secret manager. |
| Operator authentication | `required`, `optional`, and explicitly selected legacy `token` modes; individual login/session/logout; account create/list/reset/disable CLI; rate limiting. Required/optional auth suites 12/12 each; lifecycle 7/7. | **Waiting on manual input from Naeem** | Select the deployed mode and provision the first account for `required`. Roles are labels only; RBAC, MFA and per-operator audit are not implemented. |
| Backup/restore | Backup and restore scripts; isolated PostgreSQL drill 6/6 | **Waiting on manual input from Naeem** | Enable scheduled backups, set retention/alerts, approve or replace proposed RPO ≤24h and RTO ≤4h, and record a provider restore drill. |
| Deployment | Typecheck/build passed; production-equivalent local preflight passed; standalone API 172/172; token-mode PostgreSQL API suites 172/172 twice; migration 21/21 | **Waiting on manual input from Naeem** | Deploy to the selected host, verify real HTTPS/database/session behavior, then run `npm run smoke:deploy` with protected live settings. |
| Client UAT | Sign-off pack includes auth modes, records, appointments, vaccinations, billing, inventory, outbreaks, analytics, error states and recovery review | **Waiting on manual input from Naeem** | Client executes against the deployed build, records outcomes, obtains veterinarian review, and signs `UAT-SIGNOFF.md`. |

The authentication role field is descriptive only: every authenticated account currently has the same API permissions. `optional` allows anonymous API access; it is not a private-data login mode. The legacy shared token is accepted only when `AUTH_MODE=token` is explicitly selected.

**Release decision: NO-GO** for production launch, production-data entry, or merge to `main` until the manual gates close and the auth limitations are accepted or replaced. Local `main` and the local `v1.0.0-single-clinic` tag still target baseline `3d97fe6e42994edce1e0f56ded2b326f319bc3a7`.

The readiness work is committed locally on `chore/vetflow-handover-readiness`. GitHub returned HTTP 403 on push; the remote readiness branch and baseline tag remain absent, while `origin/main` remains on the baseline. A GitHub credential accepted for repository writes is needed to finish publication. No merge to `main` is authorized.
