# PostgreSQL backup and restore runbook

## Scope and safeguards

`npm run db:backup` uses `pg_dump` custom format, writes mode-0600 archive and SHA-256 sidecar files into a mode-0700 directory (default `./backups`, configurable via `VETFLOW_BACKUP_DIR`), and does not echo the database URL. Store backups outside the application checkout on encrypted, access-controlled storage with retention/versioning. Do not treat a backup kept only beside the app as disaster recovery.

Restore requires the target URL in `VETFLOW_RESTORE_DATABASE_URL` and the explicit `--confirm-empty-target` flag. It validates the checksum and archive, refuses a database with any user objects, refuses the configured source database, does not pass destructive `--clean`/`DROP` flags, and checks for `public.animals` after restore. It is not a substitute for a managed provider's point-in-time recovery.

## Create a backup

Run in a controlled shell where `DATABASE_URL` is supplied from a secret store or protected environment file; do not put the URL directly in shell history.

```bash
npm run db:backup
```

Custom local directory:

```bash
VETFLOW_BACKUP_DIR=/secure/path/vetflow-backups npm run db:backup
```

Keep the `.dump` and matching `.dump.sha256` together. Record timestamp, database identity, size, checksum, operator, and result in the operational log without recording credentials or customer data.

## Restore drill to a new empty database

1. Provision a new, isolated empty PostgreSQL database. Never use the live database as a restore target.
2. Supply the target URL through the hosting secret store or protected environment, not a command-line literal:

   ```bash
   export VETFLOW_RESTORE_DATABASE_URL
   ```

3. Restore using a backup file and explicit confirmation; do not put the URL in shell history or process arguments:

   ```bash
   node scripts/db-restore.mjs \
     --backup /secure/path/vetflow-YYYY-MM-DDTHH-MM-SS-sssZ-<pid>.dump \
     --confirm-empty-target
   ```

4. Verify the script reports valid SHA-256, readable archive, zero target objects, successful completion and `public.animals` present.
5. Point a **separate staging instance** at the restored database and verify `GET /api/health` reports `status: ok` and `mode: postgres`; authenticate; compare representative row counts and totals with a pre-backup evidence record; inspect startup/migration logs; run read-only workflow checks.
6. Record the source backup timestamp, restore start/end times, result, row-count evidence, and any loss/gap. Keep the isolated target until the drill is accepted, then dispose of it using the database provider's approved deletion process.
7. For a real incident, stop writes, identify the approved backup/point-in-time, restore to a fresh database, validate, obtain owner approval, then switch application configuration. Never run restore over a live/non-empty database.

## Verification and scheduling

Local test command:

```bash
npm run test:backup-restore
```

It creates an ephemeral local cluster using the PostgreSQL server binary matching `pg_dump`, generates a random test password, verifies archive/checksum permissions, restores to an empty test database, compares a probe row, and confirms corrupt and non-empty restores are refused. Install the matching server package for the `pg_dump` major version to run this drill.

The repository cannot configure provider backups/schedulers without Naeem's hosting/database account, credentials, retention decision, and storage target. In the provider console, create a **daily** encrypted backup job at a quiet time; alert on failed or missing backups; retain at least one off-instance copy and a client-approved retention period; grant restore rights to named responsible operators; schedule and retain an evidence-backed restore drill at least quarterly. Set the task to fail if the last success exceeds 24 hours.

## RPO / RTO — proposed, not approved

- **Proposal only:** RPO ≤24 hours, assuming one verified backup every day; data entered after the last completed backup could be lost.
- **Proposal only:** RTO ≤4 hours from incident declaration to validated service restoration. This has not been measured and must not be represented as a commitment.
- Naeem/client must approve or replace both values, backup frequency, retention, provider/PITR needs, monitoring owner and restore-drill frequency. Until that approval and a provider-level successful drill, production handover is NO-GO.
