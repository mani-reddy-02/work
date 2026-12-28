# MediQuee — Known Limitations & Remaining Manual Actions (Updated Pass 2)

**Date:** 2026-12-28

---

## 1. Approval-Gated / External Actions Only
1. **Prisma Migration Baseline (`CRIT-06`)**: Offline baseline SQL is generated (`backend/prisma/sql/baseline-full-schema.sql`, `50` tables + `17` enums) with cutover guide (`README_BASELINE_AND_LOADTEST.md`). Run `prisma migrate resolve --applied` on staging clone first, then production (**never** `prisma migrate reset`).
2. **Apply 1 Remaining Index (`HIGH-14`)**: `41/42` indexes are already live on prod (`CONCURRENTLY`). Typo fixed locally (`"PlatformLabTest"` → `platform_lab_tests`); run `idx_platform_lab_test_dept_id` on prod.
3. **Hardened Supabase RLS (`CRIT-07`)**: **Completed on prod** (`51/51` public tables enabled, `53` tables with policies). Verify no client uses direct PostgREST `anon` reads on private tables.
4. **Meta WhatsApp Webhook (`HIGH-03`)**: Callback URL verified and saved in Meta Developer App (`https://mediquee.in/api/v1/whatsapp/webhook`). Confirm `messages` field is subscribed and `WHATSAPP_APP_SECRET` is set in prod `backend/.env`.
5. **Remaining Credential Check (`CRIT-05`)**: `admin@mediquee.com` (`SUPER_ADMIN`) rotated, `5` test `NURSE` accounts deactivated, and `JWT_SECRET` rotated on prod. Have the 1 remaining active nurse (`nurse.5140df53@mediquee.com`) reset their password via **Forgot Password → WhatsApp OTP**.
6. **Hosting `VITE_BASE_PATH` (`HIGH-10`)**: Confirm whether `Hospital` & `Admin` deploy under Nginx subpaths (`/hospital/`, `/admin/`) or Vercel root domains (`VITE_BASE_PATH=/`).
7. **Dependency Upgrades (`MED-15`)**: Review and approve `npm audit` remediation (`18` total: `0` critical, `10` high, `8` moderate).
8. **Play Console Post-Upload (`HIGH-12`)**: Await D-U-N-S (`DR112920263844941300`) → Play Console org verification → upload AAB → add App Signing SHA-256 for `in.mediquee.hospital` to `assetlinks.json`.

## 2. Remaining Architecture, Product & QA Scope Items
- **Single-process in-memory state**: Rate limiters (`MemoryStore`), `responseCache`, account lockout, and schedulers (`doctor-override` 30s, `reminder-scheduler` 5m) require Redis/locks before scaling to multiple PM2 cluster workers.
- **Unverified 500-VU Load Capacity**: Staged `k6` script is ready at `backend/scripts/k6-staged-500vu.js` (zero mutations; `k6` not installed locally). Run on an isolated staging environment using Supabase port `6543` transaction pooler.
- **No APM / Alerting**: Production still uses `morgan('dev')` without Sentry/Prometheus/OpenTelemetry.
- **Feature Backlog**: Patient `FamilyMembers` DB sync, `Medicines` pharmacy backend catalog, PayU/Razorpay refund workflows, Email/SMS/FCM push delivery, Super Admin sub-admin RBAC UI, global 401 session-expiry interceptors, Hospital/Admin automated test suites.
- **On-device Android QA**: Test both signed APKs on a physical Android device or emulator (checking camera/mic video consultations & file uploads).
- **Historical Script Cleanup**: `31` root scripts, `31+` backend scripts, `7` admin scripts (now zero lint errors), and `LabTestList.tsx.bak` remain preserved until owner approves deletion.
