# MediQuee — Known Limitations & Remaining Manual Actions (Updated Pass 2)

**Date:** 2026-12-28

---

## 1. Approval-Gated / External Actions Only
1. **Prisma Migration Baseline (`CRIT-06`)**: Baseline the 45/50 unmigrated models safely without `prisma migrate reset` (see `MEDIQUEE_DEPLOYMENT_HANDOVER.md`).
2. **Apply Hardened Supabase RLS (`CRIT-07`)**: Run the updated `backend/src/scripts/apply-supabase-rls.ts` on staging first, then production.
3. **Apply SQL Index Proposal (`HIGH-14`)**: Review and run `backend/prisma/sql/recommended-hardening-indexes.sql` on staging/production (with `CONCURRENTLY` in prod to avoid locks).
4. **Meta WhatsApp Webhook Secrets (`HIGH-03`)**: Set `WHATSAPP_WEBHOOK_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET` in production `backend/.env`.
5. **Credential Rotation (`CRIT-05`)**: Rotate any `SUPER_ADMIN`/nurse passwords previously reset by the legacy `sync-passwords-file.ts` script.
6. **Hosting `VITE_BASE_PATH` (`HIGH-10`)**: Confirm whether `Hospital` & `Admin` deploy under Nginx subpaths (`/hospital/`, `/admin/`) or Vercel root domains (`VITE_BASE_PATH=/`).
7. **Dependency Upgrades (`MED-15`)**: Review and approve `npm audit` remediation (`18` total: `0` critical, `10` high, `8` moderate).
8. **Play Console Post-Upload (`HIGH-12`)**: Add Google Play App Signing SHA-256 for `in.mediquee.hospital` to `assetlinks.json`, and optionally add logged-in dashboard screenshots alongside the 4 captured `1080×1920` screenshots.

## 2. Remaining Architecture, Product & QA Scope Items
- **Single-process in-memory state**: Rate limiters (`MemoryStore`), `responseCache`, account lockout, and schedulers (`doctor-override` 30s, `reminder-scheduler` 5m) require Redis/locks before scaling to multiple PM2 cluster workers.
- **Unverified 500-VU Load Capacity**: Run `k6` or `npm run loadtest` (`backend/scripts/load-test.mjs`) on an isolated staging environment with synthetic data (using Supabase port `6543` transaction pooler).
- **No APM / Alerting**: Production still uses `morgan('dev')` without Sentry/Prometheus/OpenTelemetry.
- **Feature Backlog**: Patient `FamilyMembers` DB sync, `Medicines` pharmacy backend catalog, PayU/Razorpay refund workflows, Email/SMS/FCM push delivery, Super Admin sub-admin RBAC UI, global 401 session-expiry interceptors, Hospital/Admin automated test suites.
- **On-device Android QA**: Test both signed APKs on a physical Android device or emulator (checking camera/mic video consultations & file uploads).
- **Historical Script Cleanup**: `31` root scripts, `31+` backend scripts, `7` admin scripts (now zero lint errors), and `LabTestList.tsx.bak` remain preserved until owner approves deletion.
