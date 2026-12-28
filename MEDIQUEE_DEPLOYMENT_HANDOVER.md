# MediQuee — Deployment & Technical Handover Guide

**Updated:** 2026-12-28 (Pass 2) | *(Contains NO secrets, keys, passwords, or connection strings.)*

---

## 1. Platform Architecture
- **Patient Web (`medi-user`)**: React 19 + Vite 8 + Tailwind v4 SPA (`https://mediquee.in/`)
- **Hospital Partner Web (`MediQuee Hospital/frontend`)**: React 19 + Vite 8 + Tailwind v3 SPA serving 5 roles (`admin`, `doctor`, `nurse`, `receptionist`, `lab`) at `https://mediquee.in/hospital/` or `https://hospital.mediquee.in/`
- **Super Admin Web (`mediquee admin`)**: React 19 + Vite 8 + Tailwind v4 SPA at `https://mediquee.in/admin/` or `https://admin.mediquee.in/`
- **Backend API (`backend`)**: Express 5 + Prisma 6 + TypeScript (`dist/server.js`) mounted on `/api/v1`, `/v1`, `/api`, managed via PM2 behind Nginx
- **Database & Storage**: Supabase PostgreSQL (`50` models, `17` enums) + 5 Storage buckets (`reports`, `licenses`, `attachments` private; `avatars`, `icons` public)
- **Android Apps**:
  - `medi-user-android` (`in.mediquee.app`, v1.0.4) — TWA + hardened WebView fallback
  - `medi-hospital-android` (`in.mediquee.hospital`, v1.0.0) — Embedded zero-URL-bar WebView + native splash animation

## 2. Environment Variable Names Required (`backend/.env` — Names Only)
- **Core:** `NODE_ENV`, `PORT`, `HOST`, `JWT_SECRET` (≥32 chars in prod), `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `PHONE_ENCRYPTION_KEY` (recommended independent key), `AUTH_SUPER_ADMIN_REQUIRE_OTP`, `REQUIRE_SUPERADMIN_DOCTOR_APPROVAL`
- **Supabase / DB:** `DATABASE_URL`, `DIRECT_URL`, `DB_POOL_MAX`, `DB_CONN_TIMEOUT_MS`, `DB_QUERY_TIMEOUT_MS`, `DATABASE_SSL_CA`, `DATABASE_SSL_REJECT_UNAUTHORIZED`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- **WhatsApp / Meta:** `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_API_VERSION`, **`WHATSAPP_WEBHOOK_VERIFY_TOKEN`**, **`WHATSAPP_APP_SECRET`**, `META_WA_OTP_TEMPLATE_NAME`, `META_WA_TEMPLATE_NAME`, `META_WA_TEMPLATE_LANGUAGE`
- **Exotel CCM:** `EXOTEL_ACCOUNT_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN`, `EXOTEL_SUBDOMAIN`, `EXOTEL_BASE_URL`, `EXOTEL_CALLER_ID`, `EXOTEL_APP_ID`, `EXOTEL_STATUS_CALLBACK_URL`, `EXOTEL_WEBHOOK_SECRET`, `EXOTEL_ENABLE_RECORDING`
- **Payments:** `PAYMENT_GATEWAY`, `PAYU_ENV`, `PAYU_MERCHANT_KEY`, `PAYU_MERCHANT_SALT`, `PAYU_CALLBACK_BASE_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **LiveKit:** `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
- **AI & Translation:** `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_CLOUD_TRANSLATE_API_KEY`, `TRANSLATION_MAX_LENGTH`, `TRANSLATION_TIMEOUT_MS`, `TRANSLATION_CACHE_TTL_MS`

*Frontend hosting note:* If deploying `MediQuee Hospital/frontend` or `mediquee admin` on **Vercel** at root domain (`hospital.mediquee.in` / `admin.mediquee.in`), set `VITE_BASE_PATH=/` in build env; if serving under Nginx subpaths (`/hospital/`, `/admin/`), keep default `base`.

## 3. Safe Deployment Procedure (Recommended)
1. Take a Supabase PostgreSQL backup/snapshot before deploying schema changes.
2. Run Node 22 LTS (removes `@supabase/*` `EBADENGINE` warnings and fixes native WebSocket in `storage:migrate`).
3. Install deterministically with `npm ci` (avoid `npm install` in production).
4. Run `npm run build` across `backend`, `medi-user`, `MediQuee Hospital/frontend`, and `mediquee admin`.
5. Run `npx prisma generate` (avoid blind `prisma db push` once migration baseline is completed).
6. Review and run non-destructive FK/filter index proposal when approved: `backend/prisma/sql/recommended-hardening-indexes.sql` (**NOT executed on live DB**).
7. Reload backend gracefully with `pm2 reload mediquee-backend --update-env` (graceful `SIGTERM`/`SIGINT` shutdown now implemented in `server.ts`).
8. Validate Nginx (`sudo nginx -t && sudo systemctl reload nginx`) and verify:
   - `GET https://mediquee.in/api/health`
   - `GET https://mediquee.in/api/v1/health/db`
   - `GET https://mediquee.in/hospital/login`
   - `GET https://mediquee.in/.well-known/assetlinks.json`

### Automated CI Quality Gate
- **Workflow:** `.github/workflows/ci.yml` (runs on Node 22: `npm ci`, `prisma generate`, production builds for `backend` + all 3 web apps, `oxlint --quiet` across all 3 frontends, `npm run test:security:offline`, `phase1-security-remediation.test.ts`, and `medi-user` Vitest suite).
- *(Note: `HIGH-15` Redis-backed rate limits/locks, structured logging/APM, and automated backup verification remain pending.)*

## 4. Safe Prisma Migration Baseline Plan (`CRIT-06`)
Currently `backend/prisma/migrations/` contains only 2 migrations (`init` = 4 tables, `add_call_logs` = 1 table) while `schema.prisma` has 50 models. **Do NOT run `prisma migrate reset`.**
- Full offline baseline SQL is ready at **`backend/prisma/sql/baseline-full-schema.sql`** (`53,349` bytes, `50` tables + `17` enums = `67` DDL objects, generated offline with `prisma migrate diff --from-empty`).
- Complete step-by-step cutover instructions (`prisma migrate resolve --applied` on staging clone first) and the staged 500-VU `k6` load test runbook are documented in **`backend/prisma/sql/README_BASELINE_AND_LOADTEST.md`**.
- **Live DB status (2026-12-28):**
  - Hardened `apply-supabase-rls.ts` **applied** (`51/51` public tables RLS enabled, `53` tables with policies).
  - `41/42` indexes from `recommended-hardening-indexes.sql` **applied `CONCURRENTLY`** (`45` total `idx_*` live); `"PlatformLabTest"` → `platform_lab_tests` typo fixed locally — run `idx_platform_lab_test_dept_id` on prod.
  - `admin@mediquee.com` (`SUPER_ADMIN`) password rotated, `5` test `NURSE` accounts deactivated, and `JWT_SECRET` rotated (`pm2 reload --update-env`).
- **Staged 500-VU Load Test:** Script ready at `backend/scripts/k6-staged-500vu.js` (read-only by default, refuses non-local targets unless `-e ALLOW_NON_LOCAL=true`, zero OTP/WhatsApp/payment/call/video triggers). *(Not yet executed — `k6` not installed locally.)*

## 5. Android Release Build Procedure
Both keystores (`medi-user-android/keystore/` & `medi-hospital-android/keystore/`) and `keystore.properties` are local and gitignored — **transfer securely out-of-band**.
- **Hospital App (`in.mediquee.hospital`):**
  `cd medi-hospital-android && ./gradlew.bat clean assembleRelease bundleRelease lintRelease --no-daemon`
  - Outputs: `app/build/outputs/bundle/release/app-release.aab` (Play Store) & `app/build/outputs/apk/release/app-release.apk` (testing).
  - **Store Screenshots (`1080×1920`, captured from live `https://mediquee.in/hospital/*` with `MediQueeHospitalApp/1.0` UA):** `medi-hospital-android/store-assets/screenshot-1-login.png`, `screenshot-2-register.png`, `screenshot-3-terms.png`, `screenshot-4-privacy.png` *(optional logged-in dashboard screenshots remain post-enrollment)*.
- **Patient App (`in.mediquee.app`):**
  `cd medi-user-android && ./gradlew.bat clean assembleRelease bundleRelease --no-daemon`
- **Post-Upload:** Copy Google Play **App Signing key SHA-256** into `https://mediquee.in/.well-known/assetlinks.json` (`medi-user/public/.well-known/assetlinks.json`) and `MediQuee Hospital/frontend/public/.well-known/assetlinks.json`.

## 6. Backup, Recovery & External Services Ownership Transfer
- Transfer ownership/admin access for: GitHub (`mani-reddy-02/work`), VPS/Vercel, Domain/DNS (`mediquee.in`), Supabase (enable daily backups + PITR), Meta WABA, Exotel, PayU, Razorpay, LiveKit Cloud, Google Cloud (Gemini/Translate), and Google Play Console.
- Verify Supabase daily backup restore drill on a staging project before final sign-off.
- Recommended staging load test: run `k6` or `npm run loadtest` (`backend/scripts/load-test.mjs`) against an isolated staging environment up to 500 VUs (with Supabase transaction pooler port `6543` + `?pgbouncer=true`) and record p95/p99 latency and error rates.
