# MediQuee — Feature Implementation Status Matrix

> **Audit Basis:** Directly verified against backend routes, Prisma schema, and frontend portals.
> Features are strictly classified into **Implemented**, **Implemented (External Credential Dependent)**, **Partially Implemented**, and **Planned / Proposed**.

---

## 1. Fully Implemented Core Features

| Domain | Feature | Applications Involved | Notes |
| :--- | :--- | :--- | :--- |
| **Identity & Access** | Registration, Login, JWT Auth & Password Reset | Backend, Patient Web, Hospital Portal, Admin Portal | Includes IP rate limiting, bcrypt hashing, authoritative DB user reload, and WhatsApp OTP verification/reset endpoints. |
| **Multi-Tenant Isolation** | Hospital Onboarding & Verification Shield | Backend, Hospital Portal, Admin Portal | Multi-step Hospital and Laboratory registration with license document upload; Super Admin approval gates operational facility routes (`VerifiedFacilityRoute`). |
| **RBAC & Permissions** | 7 System Roles & Per-Hospital Permission Matrix | Backend, Hospital Portal | `SUPER_ADMIN`, `HOSPITAL_ADMIN`, `DOCTOR`, `NURSE`, `RECEPTIONIST`, `LAB_ADMIN`, `PATIENT`, plus granular `RolePermission` toggles managed by Hospital Admins. |
| **Discovery & Booking** | Hospital, Specialty, Condition & Doctor Discovery | Backend, Patient Web | Geolocation reverse-geocoding (Nominatim + Haversine radius filtering), disease-to-specialty mapping, doctor schedules, and availability slots. |
| **OP Consultations** | Outpatient Slot Booking, Walk-In Registration, Check-In & Queue | Backend, Patient Web, Hospital Portal | End-to-end lifecycle (`PENDING` → `WAITING` → `IN_CONSULTATION` → `COMPLETED` / `CANCELLED`), rescheduling, vitals capture, and receptionist queue screens. |
| **Clinical Workflows** | Vitals, Diagnosis, E-Prescriptions & Doctor Lab Orders | Backend, Hospital Portal, Patient Web | Atomic consultation recording, HTML-escaped digital prescription generation stored securely, longitudinal patient clinical history, and doctor OPD presence states (`AVAILABLE_IN_OPD`, `ON_BREAK`, `IN_SURGERY`, `OFF_DUTY`). |
| **Diagnostics & Labs** | Walk-In Lab Orders, Test Catalog, Packages & Reports | Backend, Patient Web, Hospital Portal, Admin Portal | Multi-stage `LabBookingStatus` workflow (`PAYMENT_PENDING` through `REPORT_READY` / `COMPLETED`), specimen metadata, and secure report upload/download. |
| **Home Care** | Home Sample Collection & Home Nursing Visits | Backend, Patient Web, Hospital Portal, Admin Portal | Nurse assignment, visit calendar, status tracking, phlebotomist/home sample requests, and hospital nursing service offerings. |
| **Patient Self-Service** | Family Members, BMI Tool, Bookings & Medical Reports | Patient Web, Backend | Booking history, cancellation/reschedule, report downloads, and client-side BMI calculator. |
| **Real-Time Alerts** | Server-Sent Events (SSE) Notifications & Reminder Scheduler | Backend, Patient Web, Hospital Portal, Admin Portal | Persistent notifications, unread counts, strict cross-tenant/role authorization filtering, live SSE push stream, browser chimes, and 5-minute background reminder scheduler. |
| **Trust & Governance** | Verified Reviews, Posters, FAQs, Insurance Discovery & Marketing/Camp Requests | Backend, Patient Web, Hospital Portal, Admin Portal | Review moderation workflow (`Review`, `ReviewAggregate`, `ReviewInvitation`), dynamic home posters, FAQs, insurance catalog, and hospital camp/marketing requests. |
| **Mobile Wrapper & PWA** | Installable PWA Shell & Android TWA + WebView Fallback | Patient Web, Android App | Service worker offline fallback, Web App Manifest, Digital Asset Links, and Android TWA launcher with automatic Razorpay-compatible WebView fallback. |

---

## 2. Implemented Features Dependent on External Credentials / Configuration

These modules are fully coded end-to-end in the codebase, with runtime execution conditioned on external cloud credentials:

| Feature | Integration | Fallback Behavior When Unconfigured |
| :--- | :--- | :--- |
| **Online Payment Checkout & Settlements** | Razorpay + HMAC Webhooks | Payment status helper reports unconfigured state; settlements/payout tables remain structured for administrative tracking. |
| **Video Telemedicine Consultations** | LiveKit Cloud WebRTC | Configuration status endpoint exposes readiness; room token generation fails cleanly with a structured configuration error until LiveKit credentials are supplied. |
| **Masked Patient–Hospital Voice Calls** | Exotel CCM Programmable Connect | Automatic fallback from CCM Applet flow to Direct Connect mode when applet ID is omitted; requires Exotel credentials for live PSTN bridging. |
| **WhatsApp OTP & Lifecycle Drips** | Meta WhatsApp Cloud API | Message/OTP records track delivery attempts; live Meta template dispatch requires configured Graph API tokens. |
| **Health Education Assistant (`MediQuee AI`)** | Groq / Gemini / OpenRouter / OpenAI | Automatically falls back to the built-in offline bilingual (`en`/`te`) Clinical Knowledge Engine when external LLM keys are absent or unavailable. |
| **Cloud Object Storage** | Supabase Storage | Automatically serves from resilient local disk storage (`uploads/`) with unified streaming/proxy routes. |

---

## 3. Partially Implemented Features

| Feature | Current State in Codebase | Missing / Remaining Work |
| :--- | :--- | :--- |
| **Medicines / Pharmacy Ordering (`medi-user`)** | Dedicated UI page (`Medicines`) with search bar, detail card view, and temporary client-side state. | Initialized with an empty client array; no backend medicine catalog API, inventory model, or pharmacy checkout flow exists yet. |
| **Admin Placeholder Module (`AdvancedPlaceholders`)** | Contains legacy placeholder components (including a "SRS V2" note for Video Consultations and simple Transaction/Settlement stubs). | Dedicated full pages (`VideoConsultations`, `Transactions`, `Settlements`) are wired into the Admin router, leaving the legacy placeholder file unused in source. |
| **Patient Web Booking Flow Test Maintenance** | `14/18` test files pass in the latest Vitest run (`SplashScreen` and `CompliancePages` pass). | `4` booking-flow test specs (`DepartmentBooking`, `HomeSampleList`, `LabTestList`, `Specialties`) show existing test failures requiring mock/UI synchronization. |
| **Automated Backend Test Execution** | `24` test and verification scripts exist in `backend`. | Uses sequential `ts-node` scripts rather than a unified CI test runner; live end-to-end execution status of all 24 scripts in this environment was not verified in full. |

---

## 4. Planned / Proposed Future Capabilities (Not Yet Implemented)

- **E-Pharmacy & Prescription Fulfillment:** Backend pharmacy catalog, prescription-to-order cart, and home medicine delivery tracking.
- **Transactional Email & Native Mobile Push (FCM):** SMTP/email dispatch service and Firebase Cloud Messaging for background mobile push alerts outside browser sessions.
- **ABDM / FHIR Interoperability:** Standardized national health ID (ABHA) linking and HL7 FHIR clinical record exchange.
- **Hospital Bed / IPD Management:** Inpatient admissions, ward/ICU bed tracking, and billing beyond outpatient, diagnostics, video, and home nursing.
- **Expanded Regional Languages:** Addition of Hindi and further regional Indian languages beyond the currently implemented English and Telugu translations.
