# MediQuee — Safe Prisma Baseline (`CRIT-06`) & Staged 500-VU k6 Load Test Guide

## 1. Safe Prisma Migration Baseline (`CRIT-06`)
`baseline-full-schema.sql` (`50` tables + `17` enums = `67` DDL objects) was generated **100% offline** via:
```bash
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
```
It is intentionally stored under `prisma/sql/` (not `prisma/migrations/`) so `prisma migrate deploy` cannot accidentally try to re-create tables on the live production database.

### Safe cutover procedure (run on a staging clone first, NEVER run `prisma migrate reset`)
1. **Take a fresh `pg_dump` backup** of Supabase (`DIRECT_URL`).
2. **Verify live schema parity** against `prisma/schema.prisma` (read-only):
   ```bash
   cd ~/mediquee/backend
   npx prisma migrate diff --from-url "$DIRECT_URL" --to-schema-datamodel prisma/schema.prisma --script
   ```
   Review any reported differences before marking baseline applied.
3. **Create a clean baseline migration folder** (moving old partial migrations to an archive folder outside `prisma/migrations/` only after team sign-off):
   ```bash
   mkdir -p prisma/migrations/00000000000000_baseline_full_schema
   cp prisma/sql/baseline-full-schema.sql prisma/migrations/00000000000000_baseline_full_schema/migration.sql
   ```
   *(Keep `migration_lock.toml` unchanged and keep a Git tag/copy of the old `20260906080602_init` and `20261118_add_call_logs` folders for audit history.)*
4. **Mark baseline as already applied (no tables dropped or recreated):**
   ```bash
   npx prisma migrate resolve --applied 00000000000000_baseline_full_schema
   npx prisma migrate status
   ```
   Expected output: `Database schema is up to date!`.
5. Going forward, make schema changes via `npx prisma migrate dev` on dev/staging and `npx prisma migrate deploy` on production (stop using `prisma db push` in production).

> **Note:** Remember to also add `recommended-hardening-indexes.sql` (typo fixed: `"PlatformLabTest"` → `platform_lab_tests`) into a follow-up index check if setting up a brand-new environment from scratch.

---

## 2. Staged 500-VU `k6` Load Test (`backend/scripts/k6-staged-500vu.js`)
The script ramps safely: `50 → 150 → 300 → 500 → 0` VUs over 4.5 minutes using **read-only** discovery/health endpoints (plus optional authenticated reads via `-e AUTH_TOKEN=...`). It **never** triggers OTPs, WhatsApp messages, payments, Exotel calls, or LiveKit video sessions, and refuses non-local targets unless `-e ALLOW_NON_LOCAL=true` is explicitly set.

### Install `k6` (Ubuntu VPS / staging runner)
```bash
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77E6C497
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install -y k6
```

### Run against staging (authorized target only)
```bash
cd ~/mediquee/backend
k6 run -e BASE_URL=https://staging.mediquee.in -e ALLOW_NON_LOCAL=true \
  --summary-export=k6-500vu-summary.json \
  scripts/k6-staged-500vu.js
```

### Optional zero-install fallback (already in repo)
If `k6` isn't installed on the test machine, use the built-in Node runner:
```bash
node scripts/load-test.mjs --url http://localhost:5000 --stages 50,150,300,500 --duration 10
```

### Acceptance criteria before claiming 500-VU capacity
- `http_req_failed` `< 1%`
- `http_req_duration` `p(95) < 800ms`, `p(99) < 1500ms`
- Zero PM2 restarts / memory leaks during the 500-VU plateau
- Confirm Supabase transaction pooler (port `6543` + `?pgbouncer=true`) is used under load
