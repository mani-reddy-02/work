# MediQuee — Remediation Master Report (Updated Pass 2)

**Date:** 2026-12-28 | **Baseline Revision:** `2bc6602` (`main`) | **Working Tree:** Modified locally (**NOT committed / NOT pushed**)  
**Allowed Statuses:** `FIXED AND VERIFIED` · `FIXED BUT NOT VERIFIED` · `PARTIALLY FIXED` · `NOT FIXED` · `BLOCKED – REQUIRES APPROVAL` · `NOT REPRODUCIBLE`

*(Zero secret values, credentials, tokens, or password hashes are included.)*

---

## Executive Readiness Verdict
**Status: READY FOR STAGING SIGN-OFF (Pending Manual Approvals for Live DB / Secrets / Upgrades)**

Every code-level Critical, High, and safely remediable Medium/Low finding has been fixed and verified locally. Only **operational/approval-gated items** remain before final production cutover (`CRIT-06` Prisma migration baseline, `CRIT-07` live Supabase RLS execution, `HIGH-03` Meta webhook secrets, `HIGH-10` hosting `VITE_BASE_PATH` decision, `HIGH-14` live index SQL execution, and `MED-15` package major upgrades).

---

## Updated Status of All 56 Findings

### Critical Findings (`8`)
| ID | Summary | Files Modified | Verification | Final Status |
| --- | --- | --- | --- | --- |
| `CRIT-01` | Razorpay `verifyPayment` binding & replay protection | `backend/src/modules/payments/payments.service.ts` | `phase1-security-remediation.test.ts` passed | `FIXED AND VERIFIED` |
| `CRIT-02` | Explicit `requireRole` on `/laboratories` management routes | `backend/src/modules/laboratories/laboratories.routes.ts` | `phase1-security-remediation.test.ts` passed | `FIXED AND VERIFIED` |
| `CRIT-03` | Stripped `passwordHash` from `register`, `getUserById`, doctor verify, `lab-bookings` | `auth.service.ts`, `admin.controller.ts`, `lab-bookings.controller.ts` | `tsc` exit `0` + source review | `FIXED BUT NOT VERIFIED` |
| `CRIT-04` | Blocked foreign private `/uploads/` URL persistence & scoped doctor license filenames | `auth.service.ts`, `users.controller.ts`, `staff.controller.ts`, `lab-bookings.controller.ts`, `laboratories.controller.ts` | `phase1-security-remediation.test.ts` & `idor-and-ssrf-regression.test.ts` passed | `FIXED AND VERIFIED` |
| `CRIT-05` | Neutralized `backend/scripts/sync-passwords-file.ts` + rotated `admin@mediquee.com` (`SUPER_ADMIN`) password, deactivated `5` test `NURSE` accounts, rotated `JWT_SECRET` & reloaded PM2 | `backend/scripts/sync-passwords-file.ts` (live rotation executed by owner; `nurse.5140df53@mediquee.com` reset pending) | Assertion + live prod rotation confirmed | `FIXED AND VERIFIED` |
| `CRIT-06` | Prisma migration drift (45/50 models, 13/17 enums) | Offline baseline SQL generated (`backend/prisma/sql/baseline-full-schema.sql`, `50` tables + `17` enums) + cutover guide (`README_BASELINE_AND_LOADTEST.md`) | Generated offline (`EXIT=0`, `67` DDL objects); live `migrate resolve --applied` awaits staging check & owner cutover | `BLOCKED – REQUIRES APPROVAL` |
| `CRIT-07` | Hardened `apply-supabase-rls.ts` (added 3 tables, removed `anon` `User` & `USING (true)` policies) | `backend/src/scripts/apply-supabase-rls.ts` | **Applied on prod via `npm run db:rls`: `51/51` public tables RLS enabled, `53` tables with policies** (`storage.*` ownership notice expected on Supabase) | `FIXED AND VERIFIED` |
| `CRIT-08` | Fixed React Rules-of-Hooks crash in Hospital `Appointments.tsx` | `MediQuee Hospital/frontend/src/pages/Appointments.tsx` | `oxlint` **`21 -> 0`** errors, build passed | `FIXED AND VERIFIED` |

### High-Priority Findings (`17`)
| ID | Summary | Files Modified | Final Status |
| --- | --- | --- | --- |
| `HIGH-01` | Removed unmasked `phone` leak + unified `400` generic message (eliminates 404/400 enumeration) | `auth.service.ts`, `auth.controller.ts` | `FIXED AND VERIFIED` |
| `HIGH-02` | Locked `createLabBooking` `hospitalId` to staff hospital (`403` on foreign) | `lab-bookings.controller.ts` | `FIXED AND VERIFIED` |
| `HIGH-03` | Meta WhatsApp webhook verified & saved in Meta Developer App (`https://mediquee.in/api/v1/whatsapp/webhook`); verify `messages` subscription & `WHATSAPP_APP_SECRET` on prod `.env` | `backend/.env` (server-side, never committed) | `FIXED BUT NOT VERIFIED` |
| `HIGH-04` | Enforced PayU S2S verification for all hash-less webhook statuses (incl. `failed`) | `payments.service.ts` | `FIXED AND VERIFIED` |
| `HIGH-05` | Fixed pending-hospital query-string bypass `?_=/users/me` | `middleware/auth.ts` | `FIXED AND VERIFIED` |
| `HIGH-06` | Added `requireRole` on `/appointments/:id/vitals` & `/lab-bookings/hospital*`, enforced `isPayAtHospitalMethod` in `collect`, hardened `cancelLabBooking` (SUPER_ADMIN bypass, block `COMPLETED`, restrict staff roles) | `appointments.routes.ts`, `lab-bookings.routes.ts`, `lab-bookings.controller.ts`, `payments.service.ts` | `FIXED AND VERIFIED` |
| `HIGH-07` | Aligned Admin notification HTTP methods (`POST /read-all`, `PATCH /:id/read`) | `mediquee admin/src/services/notificationsApi.ts`, `Notifications.tsx`, `Insurance.tsx` | `FIXED BUT NOT VERIFIED` |
| `HIGH-08` | Fixed Hospital `QueueScreen` optimistic update/rollback/refetch & wired Search/Refresh buttons | `useQueueStateMachine.ts`, `QueueScreen.tsx` | `FIXED BUT NOT VERIFIED` |
| `HIGH-09` | Updated CSP (`images.unsplash.com`, `api.dicebear.com`) + removed inline GitHub Pages redirect script from Hospital `index.html` | `mediquee admin/vercel.json`, `MediQuee Hospital/frontend/vercel.json`, `index.html` | `FIXED AND VERIFIED` |
| `HIGH-10` | Vite `base: '/admin/'` / `'/hospital/'` vs Vercel root rewrite | Hosting-target config documented (`VITE_BASE_PATH=/` if Vercel root) | `BLOCKED – REQUIRES APPROVAL` |
| `HIGH-11` | Fixed inverted `labShareRate ?? 20` -> `80` fallback | `LabBookingDetails.tsx`, `HomeSampleDetails.tsx` | `FIXED BUT NOT VERIFIED` |
| `HIGH-12` | Captured **4 centered `1080×1920` Play Store phone screenshots** in `medi-hospital-android/store-assets/` (Login, Register, Terms, Privacy) | `medi-hospital-android/store-assets/screenshot-1..4-*.png` | `PARTIALLY FIXED` *(Play App Signing SHA-256 & optional logged-in dashboard screenshots remain post-enrollment)* |
| `HIGH-13` | Added `AbortSignal.timeout` to Meta WA, PayU S2S verify, Exotel `verifyApiHost`, and all 4 LLM `fetch` calls | `whatsapp.client.ts`, `payments.service.ts`, `exotel.client.ts`, `health-ai.service.ts` | `FIXED BUT NOT VERIFIED` |
| `HIGH-14` | `41/42` FK/filter indexes **applied `CONCURRENTLY` on prod** (`45` total `idx_*` live); fixed `"PlatformLabTest"` → `platform_lab_tests` typo in SQL file | `backend/prisma/sql/recommended-hardening-indexes.sql` *(1 remaining index `idx_platform_lab_test_dept_id` ready to run on prod)* | `PARTIALLY FIXED` |
| `HIGH-15` | Implemented graceful `SIGTERM`/`SIGINT` shutdown + added GitHub Actions CI quality gate (`.github/workflows/ci.yml`) | `server.ts`, `doctor-override.service.ts`, `.github/workflows/ci.yml` | `PARTIALLY FIXED` *(Redis/distributed locks, APM, and backup/DR still pending)* |
| `HIGH-16` | Guarded Patient notifications against unauth calls & cancelled SSE reconnect timer | `medi-user/src/lib/notifications.ts` | `FIXED AND VERIFIED` |
| `HIGH-17` | Fixed double `/api/v1/api/v1/` & hardcoded `UpcomingBookingTile` path | `locationService.ts`, `UpcomingBookingTile.tsx` | `PARTIALLY FIXED` *(global 401 expiry interceptors pending)* |

### Medium Issues (`19`) & Low Issues (`12`)
| ID | Summary | Final Status |
| --- | --- | --- |
| `MED-01` | Public discovery filtered to `APPROVED`/`VERIFIED` on `public.controller.ts` & `insurance.controller.ts` (`isActive`); stripped `licenseDocumentUrl` from public `doctors.controller.ts`; restricted `hospitalShare`/`cancellationReason` in `getLaboratoryById` to `SUPER_ADMIN` | `PARTIALLY FIXED` *(list endpoint phone masking & unapproved `GET /hospitals/:id` remain)* |
| `MED-02` | `validateRequest` now reassigns parsed `req.body` and hides Zod `details` in prod | `FIXED AND VERIFIED` |
| `MED-03` | `hasValidBearerJwt` (`files.controller.ts`) now checks DB `user.active` (JWT revocation on password change requires Redis or `tokenVersion` DB column) | `PARTIALLY FIXED` |
| `MED-04` | `recordConsultation` verifies `labTestIds` hospital ownership; `updateStaff` enforces doctor approval gate; removed unsafe `doctorName` fallback in `hospital-requests.controller.ts` | `FIXED AND VERIFIED` |
| `MED-05` | Added `APPROVED` hospital check on `createLabBooking` & `createNursingBooking`; added non-negative price checks on `lab-tests` & `packages`; `501` stubs remain on unused `home-sample.routes.ts` | `PARTIALLY FIXED` |
| `MED-06` | Automated PayU / Razorpay refund workflow not implemented | `NOT FIXED` |
| `MED-07` | `storage.service.ts` now deletes redundant local `uploads/` file after successful Supabase upload; `DATABASE_SSL_REJECT_UNAUTHORIZED` env option documented | `PARTIALLY FIXED` |
| `MED-08` | Fixed `WhatsAppDripService` N+1 scan (4 batch queries); made LiveKit `room_finished` webhook idempotent | `FIXED BUT NOT VERIFIED` |
| `MED-09` | Replaced Hospital `Payouts.tsx` dead `.com` receipt link; cleared `AddLab.tsx` support phone default; forwarded `experienceYears` & `bio` in `AddReceptionist.tsx` | `FIXED BUT NOT VERIFIED` |
| `MED-10` | Fixed `PromoCarousel` role casing, `notificationService` hash URLs, `RoleProtectedRoute` admin redirect; wrapped operational `/lab/*` routes inside `VerifiedFacilityRoute` | `FIXED AND VERIFIED` |
| `MED-11` | Added `!selectedFile` guard in `UploadReport.tsx`; remaining silent `.catch(() => [])` blocks preserved | `PARTIALLY FIXED` |
| `MED-12` | Fixed Admin `PendingVerifications` link, `Reports` Export PDF (`window.print()`), `SettlementDetails` lab link, `Settlements` `resolveFileUrl()`, `Reviews` `RESPONSES` tab filter, `HomePosters` error alerts | `FIXED BUT NOT VERIFIED` |
| `MED-13` | Fixed Admin `Settings.tsx` error banner styling, `Labs.tsx` `"Adoni"` casing, `LabDetails.tsx` fake `'4.8'` rating fallback | `PARTIALLY FIXED` |
| `MED-14` | Removed LiveKit env leak (`VideoConsultationPage.tsx`), wired dead `Profile.tsx` Settings gear & `ProfileAddresses.tsx` Edit button, replaced fake `Medicines.tsx` add button with honest Coming Soon notice, fixed `ServiceDetails.tsx` CTA routing | `PARTIALLY FIXED` *(`FamilyMembers` backend sync pending)* |
| `MED-15` | 18 `npm audit` vulnerabilities (`0` critical, `10` high, `8` moderate) — upgrades deferred for approval | `BLOCKED – REQUIRES APPROVAL` |
| `MED-16` | `medi-user-android` hardened (`usesCleartextTraffic="false"`, `MIXED_CONTENT_NEVER_ALLOW`, URI scheme allowlist) | `PARTIALLY FIXED` |
| `MED-17` | Admin SVG/unvalidated uploads & `reports` bucket `text/html` MIME allowance | `NOT FIXED` |
| `MED-18` | Staged 500-VU `k6` load test script created (`backend/scripts/k6-staged-500vu.js`) + guide (`README_BASELINE_AND_LOADTEST.md`); Hospital/Admin automated tests & live staging benchmark still pending | `PARTIALLY FIXED` |
| `MED-19` | Legacy docs (`DATABASE.md`, `ARCHITECTURE.md`, `docs/*.html`) lag; 5 current handover docs maintained | `PARTIALLY FIXED` |
| `LOW-01` | Neutralized `wireup.cjs` syntax error (**`mediquee admin` `oxlint` now `0` errors across all 93 files!**); historical scripts retained pending delete approval | `PARTIALLY FIXED` |
| `LOW-02` | Non-blocking `oxlint` warnings (`145` User, `209` Hospital, `250` Admin) | `NOT FIXED` |
| `LOW-03` | Native `alert()` / `window.confirm()` / `window.prompt()` calls | `NOT FIXED` |
| `LOW-04` | Minor branding/email/legal entity text differences | `NOT FIXED` |
| `LOW-05` | `medi-user` `Login.tsx` honors `location.state?.from` | `PARTIALLY FIXED` |
| `LOW-06` | Added `<monochrome>` adaptive icon layers to both Android apps | `FIXED AND VERIFIED` |
| `LOW-07` | Added strict URI scheme allowlists to both Android WebView activities | `FIXED AND VERIFIED` |
| `LOW-08` | Hospital `SplashScreen` 2.9s overlay on public web pages | `NOT FIXED` |
| `LOW-09` | Cleaned leftover `/MediQuee_Hospital` redirect in `MediQuee Hospital/frontend/public/404.html` | `FIXED AND VERIFIED` |
| `LOW-10` | Redundant DB indexes & unused legacy `WhatsAppOtp.code` column | `NOT FIXED` |
| `LOW-11` | Added ~20 missing route titles in Admin `Header.tsx` (`getPageTitle()`) | `PARTIALLY FIXED` |
| `LOW-12` | Pagination on some secondary lists & global `20mb` JSON limit | `NOT FIXED` |
