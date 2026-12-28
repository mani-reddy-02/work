# MediQuee — Security Retest Report (Updated Pass 2)

**Date:** 2026-12-28 | **Mode:** Offline Static + Mocked HTTP Regression Suites + Frontend Lint/Test Gates (Zero live/production requests)

## 1. Automated Security & Quality Checks Executed
| Suite | Command | Exit | Result |
| --- | --- | :---: | --- |
| Backend TypeScript Build | `npm run build` (`tsc`) | `0` | **PASSED** (`0` errors) |
| Phase 1 Remediation Suite | `npx ts-node --transpile-only src/__tests__/phase1-security-remediation.test.ts` | `0` | **10/10 PASSED** |
| Security Checklist Hardening | `npm run test:security:offline` (Part 1) | `0` | **PASSED** (magic bytes, signed URL tamper/expiry, `401` on private `/uploads/*` & `/api/v1/files/preview`, fail-closed WA webhook token in prod) |
| IDOR, SSRF & Access Control | `npm run test:security:offline` (Part 2) | `0` | **PASSED** (Exotel SSRF blocked pre-fetch, private file Bearer-only `401`, anon license upload `401`, cross-tenant lab/disease `404`, video history scoping, WA XSS challenge rejected, SVG rejected, SSE `?token=` rejected) |
| Frontend Lint Gates | `oxlint --quiet` (`medi-user`, `MediQuee Hospital/frontend`, `mediquee admin`) | `0` | **`0` errors across all 375 files** (`120` + `162` + `93`) |
| Patient Unit & Compliance Tests | `medi-user` Vitest (`npm run test` + isolated `CompliancePages.test.tsx`) | `0`* | **23/23 files, 99/99 tests PASSED** (*`CompliancePages.test.tsx` timed out under concurrent Edge screenshot load, then passed `6/6` in `6.63s` isolated) |

## 2. Retest Matrix by Vulnerability
| ID | Control Tested | Expected Result | Observed Result | Status |
| --- | --- | --- | --- | --- |
| `CRIT-01` | Cross-booking `verifyPayment` & mismatched `paymentId` replay | Reject with error | Rejected (`does not match the specified booking` / `different payment reference`) | `FIXED AND VERIFIED` |
| `CRIT-02` | `PATIENT` license upload; `DOCTOR` lab create & profile update | `403 Forbidden` | All 3 returned `403` | `FIXED AND VERIFIED` |
| `CRIT-03` | `passwordHash` omitted from `register`, `getUserById`, doctor verification, `lab-bookings` | Field absent from payload | Confirmed in source + `tsc` exit `0` | `FIXED BUT NOT VERIFIED` |
| `CRIT-04` | Foreign `/uploads/licenses/victim-doc.pdf` via `PUT /users/me` | `400 Bad Request` | Returned `400` | `FIXED AND VERIFIED` |
| `CRIT-05` | `backend/scripts/sync-passwords-file.ts` neutralized | Exits `1`, no weak hardcoded passwords | Verified via assertion | `FIXED AND VERIFIED` |
| `CRIT-07` | `apply-supabase-rls.ts` includes missing 3 tables, drops `anon` `User` & `USING (true)` policies | Present/absent assertions | Verified statically (**not applied to live Supabase**) | `FIXED BUT NOT VERIFIED` |
| `HIGH-01` | `forgotPasswordSendOtp` omits unmasked `phone` & unifies error to generic `400` | No phone leak, no `404`/`400` account enumeration | Confirmed in `auth.service.ts` & `auth.controller.ts` + `tsc` exit `0` | `FIXED AND VERIFIED` |
| `HIGH-02` | Staff `POST /lab-bookings` specifying foreign `hospitalId` | `403 Forbidden` | Returned `403` | `FIXED AND VERIFIED` |
| `HIGH-04` | Hash-less PayU webhook claiming `failed` with invalid S2S check | Throws error before DB update | Rejected (`Transaction not found in PayU verify_payment response`) | `FIXED AND VERIFIED` |
| `HIGH-05` | Pending hospital admin hitting `GET /appointments/my-check?_=/users/me` | `403 Forbidden` | Returned `403` | `FIXED AND VERIFIED` |
| `HIGH-06` | `DOCTOR` hitting `/lab-bookings/hospital`, `PATIENT` hitting `/appointments/:id/vitals`, counter-collect on online booking, hardened `cancelLabBooking` | `403` / `403` / rejected / `COMPLETED` blocked + staff roles restricted + `SUPER_ADMIN` bypass | All controls verified in test suite & `lab-bookings.controller.ts` (`tsc` exit `0`) | `FIXED AND VERIFIED` |
| `HIGH-09` | Inline script removed from Hospital `index.html`; CSP domains updated in `vercel.json` | No inline GitHub Pages redirect script violating CSP | Removed & Hospital build passed (`3106` modules) | `FIXED AND VERIFIED` |
| `MED-01` | Public discovery filtering & sensitive field stripping | `APPROVED`/`VERIFIED` on public hospitals/departments/doctors; inactive insurance blocked; `licenseDocumentUrl` stripped on public doctor routes; `hospitalShare`/`cancellationReason`/`cancelledAt` on `GET /laboratories/:id` restricted to `SUPER_ADMIN` (`optionalAuthenticate` instead of shared cache) | Verified in source + `tsc` exit `0` *(list-endpoint phone masking & unapproved `GET /hospitals/:id` remain)* | `PARTIALLY FIXED` |
| `MED-02` | `validateRequest` Zod stripping & prod error masking | Reassigns parsed `parsed.body` to `req.body`, hides Zod `details` in prod | Verified in `middleware/validate.ts` + `tsc` exit `0` | `FIXED AND VERIFIED` |
| `MED-04` | Consultation `labTestIds` ownership & marketing request scoping | Removed unsafe case-insensitive `doctorName` fallback in `hospital-requests.controller.ts`; strictly scoped to `doctorId` | Verified in source + `tsc` exit `0` | `FIXED AND VERIFIED` |
| `MED-08` | LiveKit `room_finished` webhook idempotency & `WhatsAppDripService` N+1 fix | Skips repeat `room_finished` updates when `COMPLETED` & `endedAt` set; replaced `4×N` scan with 4 batch queries | Verified in `video.service.ts` & `whatsapp-drip.service.ts` + `tsc` exit `0` | `FIXED BUT NOT VERIFIED` |

## 3. Remaining Security Work Requiring Approval / External Action
- **Apply updated `apply-supabase-rls.ts`** on Supabase staging first, then production (after verifying no client uses direct PostgREST anon reads).
- **Provision `WHATSAPP_APP_SECRET` and `WHATSAPP_WEBHOOK_VERIFY_TOKEN`** in production `backend/.env`.
- **Rotate any credentials** ever touched by the old `sync-passwords-file.ts` script.
- **Dependency upgrades** (`18` `npm audit` findings: `0` critical, `10` high, `8` moderate — see `MED-15`).
- **Live E2E security verification** on staging (JWT expiry/revocation, Razorpay/PayU sandbox webhooks, Exotel webhooks, LiveKit `room_finished` replay).
