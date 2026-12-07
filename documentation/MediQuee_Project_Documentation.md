# MediQuee — Complete Product & Technical Documentation

**Product:** MediQuee — Integrated Digital Healthcare Management Platform
**Tagline:** *Healthcare at Your Doorstep*
**Document Version:** 1.0
**Date:** December 2026

---

## Table of Contents

1. Cover Page
2. Executive Summary
3. Problem Statement
4. Project Vision and Objectives
5. Platform Overview
6. User Roles and Their Responsibilities
7. Complete Feature Documentation
8. Complete Workflow Explanations
9. Technology Stack
10. System Architecture
11. Backend and API Architecture
12. Database Design
13. Security and Privacy
14. External Services and Integrations
15. UI/UX and Application Design
16. Strengths and Competitive Advantages
17. Limitations and Improvement Opportunities
18. Scalability and Future Roadmap
19. Use Cases and Real-World Scenarios
20. Conclusion

---

## Chapter 1 — Cover Page

- **Product Name:** MediQuee
- **Subtitle:** Integrated Digital Healthcare Management Platform
- **Tagline:** *Healthcare at Your Doorstep*
- **Document Title:** Complete Product & Technical Documentation
- **Version & Date:** Version 1.0 — December 2026
- **Scope:** Public-facing comprehensive product, architectural, workflow, database, and technical reference derived directly from verified codebase inspection.

---

## Chapter 2 — Executive Summary

### What MediQuee Is
**MediQuee** is a multi-tenant digital healthcare management platform that unifies outpatient hospital consultations, live video telemedicine, diagnostic laboratory testing, home sample collection, home nursing care, and patient health record management into a single connected ecosystem.

### Primary Purpose & Problems Addressed
In many outpatient clinics and regional diagnostic centers, appointment booking, queue tracking, lab reporting, home care coordination, and billing operate in disconnected silos or manual registers. MediQuee replaces fragmented workflows with coordinated digital portals tailored to each healthcare participant—patients, doctors, nurses, receptionists, diagnostic labs, hospital administrators, and platform governance administrators—backed by a unified REST API and relational PostgreSQL database.

### Target Users
- **Patients & Families:** Discover verified hospitals, specialties, doctors, diagnostic tests, and nursing services; book and pay online; attend video consultations; download reports and digital prescriptions; and access bilingual health education.
- **Hospitals & Clinical Teams:** Hospital administrators, doctors, nurses, and receptionists manage departments, staff permissions, live OPD queues, clinical notes, e-prescriptions, and home visits.
- **Diagnostic Laboratories:** Lab administrators and staff manage walk-in test orders, home sample collection schedules, test packages, and medical report uploads.
- **Platform Super Administrators:** Verify facility registrations and licenses, moderate user reviews, oversee transactions and hospital settlements, and manage platform content.

### Overall Solution & Key Value
By combining a responsive Patient Web/PWA experience, an Android Trusted Web Activity mobile app, a role-routed Hospital & Lab Operations Portal, and a Super Admin Console on top of one strict multi-tenant backend, MediQuee delivers shorter clinic coordination delays for hospitals and streamlined, transparent access to care for patients.

---

## Chapter 3 — Problem Statement

Traditional outpatient and diagnostic care delivery frequently encounters operational bottlenecks:

| Traditional Healthcare Challenge | How MediQuee Addresses It |
| :--- | :--- |
| **Manual Appointment Management** | Digital slot discovery (`DoctorSchedule`) and automated booking creation (`OPBooking`) replace paper registers and ad-hoc phone scheduling. |
| **Long Clinic Waiting Times** | Dedicated receptionist check-in and live queue screens track transitions across `PENDING` → `WAITING` → `IN_CONSULTATION` → `COMPLETED`. |
| **Fragmented Hospital & Lab Operations** | Unifies hospital OPDs, diagnostic laboratories, home sample collections, and home nursing under a single tenant-isolated facility model (`Hospital`). |
| **Difficulty Discovering Appropriate Care** | Maps patient conditions and diseases (`PlatformCondition`, `Disease`) to medical specialties (`PlatformSpecialty`) with geolocation radius filtering. |
| **Coordination & Communication Gaps** | Real-time Server-Sent Events (SSE) push alerts across web portals, paired with WhatsApp notifications/OTPs, a 5-minute background reminder scheduler, and masked patient–hospital voice calling. |
| **Manual Medical Record & Prescription Handling** | Structured consultation recording captures vitals, diagnoses, e-prescriptions, and lab orders atomically, generating downloadable records stored in object storage with local resilience fallback. |
| **Laboratory & Home Sample Tracking** | Explicit multi-stage status progression (`PAYMENT_PENDING` → `REQUESTED` → `ASSIGNED` → `SAMPLE_COLLECTED` → `IN_LAB_PROCESSING` → `REPORT_UPLOAD_PENDING` → `REPORT_READY` → `COMPLETED`). |
| **Limited Digital Accessibility** | Installable PWA with offline fallback shell, lightweight Android mobile app, bilingual English and Telugu localization, and PII-sanitized AI health education. |

> **Scope Note:** Healthcare infrastructure varies widely across institutions; MediQuee is designed to digitize clinics and diagnostic centers that adopt its web and mobile portals rather than claiming universal replacement of inpatient hospital ERP/HIS systems.

---

## Chapter 4 — Project Vision and Objectives

### Product Vision
To make quality outpatient, diagnostic, and home-based medical care easy to discover, schedule, coordinate, and manage through a connected digital ecosystem.

### Mission
Bridge patients, hospitals, doctors, nurses, and diagnostic laboratories on a unified, secure, role-aware platform that minimizes administrative friction while protecting patient privacy.

### Core Objectives
1. **Digital Healthcare Accessibility:** Provide frictionless patient discovery across web, PWA, and Android with English and Telugu language support.
2. **Operational Efficiency:** Empower hospital administrators and front-desk teams with structured queue management, digital check-in, staff role permissions, and financial settlement tracking.
3. **Better Patient Experience:** Enable transparent pricing, confirmed time slots, remote LiveKit video consultations, digital prescriptions, and direct report access.
4. **Connected Healthcare Ecosystem:** Link clinical consultations directly to doctor lab orders, diagnostic fulfillment, post-service reviews, and follow-up care.

### Long-Term Direction
Evolve from outpatient, lab, video, and home-nursing coordination toward complete e-pharmacy fulfillment, broader multilingual coverage, national health interoperability standards, and richer clinical analytics.

---

## Chapter 5 — Platform Overview

MediQuee consists of three interactive user-facing applications (plus a lightweight Android wrapper and static legal compliance portal) communicating with a single unified backend API.

### A. Patient / User Application (`medi-user` Web/PWA & Android App)
Verified implemented capabilities include:
- **Registration & Authentication:** Phone/password login, registration, JWT session persistence, and WhatsApp OTP verification and password recovery flows.
- **Patient Profile & Family Management:** Personal profile details, address management, language/appearance preferences, and family member profile management.
- **Hospital, Department, Condition & Doctor Discovery:** Browse public services, medical specialties, conditions/diseases, and verified hospitals filtered by geolocation radius (OpenStreetMap Nominatim reverse-geocoding + Haversine distance calculation).
- **OP Appointment Booking & Management:** Select doctor and time slot, confirm booking, pay via Razorpay (where configured), view upcoming/past bookings, reschedule, or cancel.
- **Laboratory Services & Home Sample Collection:** Search diagnostic tests and health packages, book walk-in lab appointments or home sample pickups, and track status.
- **Home Nursing Services:** Browse certified nursing offerings, view hospital providers, check availability, and book home nursing visits.
- **Video Consultations:** Join authorized real-time doctor–patient LiveKit video rooms directly in the browser.
- **Medical Reports & E-Prescriptions:** View and download uploaded diagnostic reports and doctor-generated digital prescriptions.
- **Health Education AI (`MediQuee AI`):** Bilingual (`en`/`te`) health education chat with emergency symptom alerts and automatic fallback to a built-in Clinical Knowledge Engine.
- **Insurance Discovery, BMI Calculator & Notifications:** Browse listed health insurance options, calculate BMI client-side, manage real-time SSE notifications, and submit verified post-service reviews.
- **Partially Implemented:** A `Medicines` page exists with search/detail UI, currently backed by an empty client state without a backend pharmacy catalog or ordering API.

### B. Hospital Management Dashboard (`MediQuee Hospital`)
Verified implemented capabilities include:
- **Onboarding & Verification Shield:** Multi-step onboarding wizards tailored to `HOSPITAL` or `LABORATORY` business types, including license upload and an approval shield (`VerifiedFacilityRoute`) that restricts operational access until Super Admin verification is approved.
- **Role-Routed Operational Workspaces:** Automatically directs authenticated staff to dedicated dashboards for **Hospital Admin**, **Lab Admin**, **Doctor**, **Nurse**, and **Receptionist**.
- **Department & Staff Management:** Create/edit hospital departments, add doctors, nurses, receptionists, and lab staff, and upload staff license documents.
- **Role-Based Access Control & Permission Management:** Hospital Admins configure per-role granular permission toggles (`RolePermission`) across their hospital.
- **Patient & Appointment Workflows:** Manage OP appointments, walk-in registrations, receptionist check-in, live OPD queue screens, doctor availability schedules/overrides, and doctor OPD presence states.
- **Clinical EHR & LiveKit Video:** Record patient vitals, clinical diagnoses, digital e-prescriptions, doctor lab orders, view patient history, and host doctor video consultations.
- **Laboratory & Home Nursing Management:** Manage test catalogs, test packages, lab orders, home sample collection, report uploads, nursing service offerings, and nurse visit assignments.
- **Payouts, Reviews, Marketing & Notifications:** View payout/settlement records, reply to reviews, submit medical camp or marketing requests, and receive real-time SSE alerts with audio chimes.

### C. Super Admin Application (`mediquee admin`)
Verified implemented capabilities include:
- **Platform Dashboard & Monitoring:** System-wide KPI views across patients, hospitals, labs, staff, and bookings.
- **Hospital & Lab Verification:** Review submitted facility registration details and documents (`HospitalVerification`) and approve or reject facilities.
- **Catalog & Operations Oversight:** Manage platform specialties/departments, lab departments, lab tests, nursing services, doctors, nurses, receptionists, patients, OP bookings, video consultations, home samples, home nursing, and reports.
- **Financial Oversight:** Track `Transactions`, `Revenue`, and `Settlements` / `SettlementDetails`.
- **Moderation & CMS:** Moderate flagged/pending patient reviews, inspect hospital marketing/medical camp requests, manage home page posters, FAQs, insurance entries, and platform settings.

---

## Chapter 6 — User Roles and Their Responsibilities

MediQuee enforces 7 explicit system roles defined in the Prisma `Role` enum and enforced in backend authorization middleware:

| Role | Purpose | Core Responsibilities | Accessible Portals / Modules | Permitted Actions | Key Restrictions |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`PATIENT`** | Care recipient / consumer | Discover providers, book OP/lab/nursing/video services, view own reports & prescriptions | Patient Web/PWA & Android App | Manage own profile, bookings, family info, reports, reviews, video rooms (own booking), masked hospital calls | Strictly isolated to own records (`patientId = userId`); blocked from internal hospital alerts and all admin/staff endpoints |
| **`SUPER_ADMIN`** | Platform operator & auditor | Verify hospitals/labs, govern catalog, moderate reviews, oversee settlements | Super Admin Portal | Approve/reject facility verifications, manage platform catalogs/CMS, inspect cross-platform finance & requests | Operates platform-wide rather than practicing clinical consultation inside a hospital |
| **`HOSPITAL_ADMIN`** | Tenant facility owner/manager | Configure hospital, departments, staff, services, RBAC permissions & payouts | Hospital Portal (Admin Workspace) | Full management within own `hospitalId`, manage `RolePermission` matrix, verify staff, view bookings/settlements | Isolated strictly to own `hospitalId`; gated by facility verification approval for live ops |
| **`DOCTOR`** | Clinical practitioner | Deliver OP & video consultations, record clinical notes, prescribe & order tests | Hospital Portal (Doctor Workspace) | View assigned OP/video schedules, toggle OPD presence, join LiveKit room, record vitals/diagnosis/prescriptions/lab orders, view authorized patient history | Scoped to own `hospitalId` and doctor assignments; requires role permission & ownership checks |
| **`NURSE`** | Home & clinical care nurse | Execute home nursing visits & update visit care statuses | Hospital Portal (Nurse Workspace) | View nurse dashboard, assigned home nursing visits, nurse calendar, update visit status | Scoped to own `hospitalId` and assigned nursing visits |
| **`RECEPTIONIST`** | Front-desk coordinator | Check in patients, register walk-ins, manage live OPD & nursing coordination | Hospital Portal (Receptionist Workspace) | View facility appointments/queues, patient check-in, queue display, receptionist nursing view | Scoped to own `hospitalId` and front-desk permissions; no clinical prescribing or RBAC admin control |
| **`LAB_ADMIN`** | Diagnostic facility manager | Operate lab orders, test catalog, home collection & report publishing | Hospital Portal (Lab Workspace) | Manage lab catalog, packages, schedules, bookings, status progression, home collections & report uploads | Scoped to own `hospitalId` lab operations |

---

## Chapter 7 — Complete Feature Documentation

### 7.1 Authentication & Authorization
1. **Purpose:** Secure account creation, login, session validation, and password recovery across all user types.
2. **Problem Solved:** Prevents unauthorized access and ensures every actor sees only permitted tenant/patient data.
3. **How It Works:** Passwords are hashed with `bcryptjs`; logins issue signed JWT tokens verified on every protected call alongside a live database check of active status, authoritative role, and `hospitalId`.
4. **User Interaction:** Login, multi-step Hospital/Lab onboarding registration, WhatsApp OTP verification, and Forgot Password flows.
5. **Backend Processing:** `auth` routes apply IP-based rate limiting (`authRateLimiter`, max 60 requests / 15 min) and Zod schema validation.
6. **Data Involved:** `User`, `Hospital`, `HospitalVerification`, `WhatsAppOtp`.
7. **Related Modules:** `users`, `staff`, `permissions`, `whatsapp`.
8. **Implementation Status:** **Implemented and active.**

### 7.2 Patient Profile & Family Management
1. **Purpose:** Enable patients to manage personal demographics, addresses, preferences, and family members for bookings.
2. **Problem Solved:** Avoids repetitive form entry during OP, diagnostic, and home care bookings.
3. **How It Works:** Authenticated patients read/update user details via `/users` and save local/profile preferences and family records.
4. **User Interaction:** Profile personal, addresses, preferences, and family member pages in the Patient Web app.
5. **Backend Processing:** `users` endpoints scoped to authenticated `req.user.id`.
6. **Data Involved:** `User`, `OPBooking`, `LabBooking`, `HomeNursingBooking`.
7. **Related Modules:** `auth`, `appointments`, `laboratories`, `home-nursing`.
8. **Implementation Status:** **Implemented.**

### 7.3 Hospital & Facility Management
1. **Purpose:** Onboard, configure, verify, and publish hospitals and laboratories on MediQuee.
2. **Problem Solved:** Standardizes provider metadata, geocoded addresses, operating details, and verification compliance.
3. **How It Works:** Multi-step onboarding creates the `Hospital` record, initial departments/tests, admin `User`, and `HospitalVerification` documents. Super Admins review and approve before full operational dashboards unlock.
4. **User Interaction:** Hospital/Lab onboarding wizards and Profile Info editors; Super Admin verification queue.
5. **Backend Processing:** Transactional onboarding in `auth`/`hospitals`, file persistence via `StorageService`, and verification state management in `admin`.
6. **Data Involved:** `Hospital`, `HospitalVerification`, `User`, `Department`, `Lab`.
7. **Related Modules:** `departments`, `staff`, `admin`, `public`, `files`.
8. **Implementation Status:** **Implemented.**

### 7.4 Departments & Platform Taxonomy
1. **Purpose:** Structure clinical specialties within each hospital and map patient conditions/diseases cleanly.
2. **Problem Solved:** Eliminates unstructured specialty naming so patients searching by symptom or specialty find matching hospitals reliably.
3. **How It Works:** Hospitals configure `Department` records linked to `PlatformSpecialty`, `PlatformCondition`, and `Disease` taxonomies.
4. **User Interaction:** Public specialty/condition browsing; Hospital Admin department CRUD; Super Admin taxonomy management.
5. **Backend Processing:** `departments`, `diseases`, and `reference` modules serve filtered listings with location awareness.
6. **Data Involved:** `Department`, `PlatformSpecialty`, `PlatformCondition`, `Disease`.
7. **Related Modules:** `hospitals`, `doctors`, `public`.
8. **Implementation Status:** **Implemented.**

### 7.5 Staff & Permission Management
1. **Purpose:** Allow Hospital Admins to onboard doctors, nurses, receptionists, and lab staff and control module access.
2. **Problem Solved:** Balances operational delegation with least-privilege access per facility.
3. **How It Works:** Staff endpoints verify permissions (`staff.create`, `staff.update`, `staff.delete`); `permissions` routes allow only `HOSPITAL_ADMIN` to read/update `RolePermission` toggles per role.
4. **User Interaction:** Staff list, add/edit forms, license uploader, and RBAC permission matrix UI in Hospital Portal.
5. **Backend Processing:** Queries strictly filtered by `req.user.hospitalId`; `HOSPITAL_ADMIN` retains full facility management authority.
6. **Data Involved:** `User`, `Permission`, `RolePermission`.
7. **Related Modules:** `auth`, `hospitals`, `doctors`, `home-nursing`.
8. **Implementation Status:** **Implemented.**

### 7.6 Doctor Management, Schedules & Presence
1. **Purpose:** Manage doctor profiles, consultation schedules, temporary schedule overrides, and live OPD availability.
2. **Problem Solved:** Prevents double-booked or stale appointment slots when doctors go on break, surgery, or off duty.
3. **How It Works:** `DoctorSchedule` defines recurring slots; `doctor-override.service` runs a background worker on server startup to auto-reactivate expired overrides; doctors update `DoctorPresenceStatus`.
4. **User Interaction:** Patient doctor discovery & slot picker; Doctor Availability & presence selector.
5. **Backend Processing:** `doctors` module calculates live available slots factoring existing bookings and overrides.
6. **Data Involved:** `User`, `Department`, `DoctorSchedule`.
7. **Related Modules:** `appointments`, `clinical`, `video`.
8. **Implementation Status:** **Implemented.**

### 7.7 OP Appointments & Queue Workflow
1. **Purpose:** End-to-end outpatient booking, walk-in registration, receptionist check-in, vitals, and completion.
2. **Problem Solved:** Replaces uncoordinated clinic queues and unclear appointment statuses.
3. **How It Works:** Bookings transition across `BookingStatus` (`PENDING`, `WAITING`, `IN_CONSULTATION`, `COMPLETED`, `CANCELLED`). Both patients (for own bookings) and hospital staff can trigger authorized updates, cancel, or reschedule.
4. **User Interaction:** 5-step patient booking flow; Receptionist Check-In & Queue Screen; Doctor OP dashboard.
5. **Backend Processing:** `appointments` and `bookings` controllers/services enforce ownership/hospital isolation and emit SSE notifications.
6. **Data Involved:** `OPBooking`, `User`, `Hospital`, `Department`, `PatientVitals`.
7. **Related Modules:** `doctors`, `clinical`, `payments`, `notifications`.
8. **Implementation Status:** **Implemented.**

### 7.8 Laboratory Services & Home Sample Collection
1. **Purpose:** Enable walk-in diagnostic test booking, health package booking, and home phlebotomy collection.
2. **Problem Solved:** Connects fragmented test catalogs and tracks specimen collection through final report delivery.
3. **How It Works:** Labs configure `Lab`, `LabSchedule`, `LabTest` (linked to `PlatformLabDepartment` and `PlatformLabTest`), and `LabPackage`. Bookings move through explicit `LabBookingStatus` milestones (`PAYMENT_PENDING`, `REQUESTED`, `ASSIGNED`, `SAMPLE_COLLECTED`, `IN_LAB_PROCESSING`, `REPORT_UPLOAD_PENDING`, `REPORT_READY`, `COMPLETED`, `CANCELLED`).
4. **User Interaction:** Patient lab & home sample booking pages; Hospital Lab Dashboard, Orders, Packages, Home Collection, and Upload Report screens.
5. **Backend Processing:** `laboratories` and `home-sample-collection` validate slots, create `LabBooking` + `LabBookingItem` rows, and link reports.
6. **Data Involved:** `Lab`, `LabSchedule`, `PlatformLabDepartment`, `PlatformLabTest`, `LabTest`, `LabPackage`, `LabBooking`, `LabBookingItem`.
7. **Related Modules:** `reports`, `payments`, `notifications`, `clinical`.
8. **Implementation Status:** **Implemented.**

### 7.9 Clinical EHR: Prescriptions, Vitals & Patient History
1. **Purpose:** Allow doctors to capture vitals, record diagnoses, write structured prescriptions, order lab tests, and review longitudinal history.
2. **Problem Solved:** Standardizes consultation documentation and gives patients immediate digital access to prescriptions.
3. **How It Works:** `POST /clinical/consultations/:bookingId/record` atomically writes `PatientVitals`, `Prescription`, `PrescriptionItem` (with `DosageTiming`), and `DoctorLabOrder`, marks `OPBooking` as `COMPLETED`, and safely escapes HTML to generate downloadable prescription artifacts via `StorageService`.
4. **User Interaction:** Doctor consultation recording modal/view & E-Prescription settings; Patient My Bookings / Reports views.
5. **Backend Processing:** Restricted to `DOCTOR`, `HOSPITAL_ADMIN`, and `SUPER_ADMIN` with hospital/doctor scoping.
6. **Data Involved:** `PatientVitals`, `Prescription`, `PrescriptionItem`, `DoctorLabOrder`, `OPBooking`, `PatientReport`.
7. **Related Modules:** `appointments`, `reports`, `laboratories`.
8. **Implementation Status:** **Implemented.**

### 7.10 Medical Reports & Storage Proxy
1. **Purpose:** Securely store, view, and download patient diagnostic and clinical reports.
2. **Problem Solved:** Eliminates lost paper lab reports and centralizes patient access across visits.
3. **How It Works:** `reports` module restricts access by authenticated patient ownership or hospital authorization; `StorageService` dual-writes to Supabase Storage and local `uploads/` directories, serving files cleanly through `/uploads/*` or `/api/v1/files/preview|view`.
4. **User Interaction:** Patient Reports page; Lab Upload Report & Report View pages.
5. **Backend Processing:** Authorization verification + stream/proxy delivery with MIME resolution.
6. **Data Involved:** `PatientReport`.
7. **Related Modules:** `laboratories`, `clinical`, `files`.
8. **Implementation Status:** **Implemented.**

### 7.11 Home Nursing Services
1. **Purpose:** Provide certified home nursing service discovery, booking, and nurse visit execution.
2. **Problem Solved:** Coordinates out-of-hospital nursing care between patients, hospital admins, receptionists, and assigned nurses.
3. **How It Works:** Super Admins curate base `NursingService` items; hospitals enable `NursingServiceOffering` pricing/availability; patients create `HomeNursingBooking` requests; hospital admins/receptionists assign nurses; nurses update visit status via dedicated nurse endpoints.
4. **User Interaction:** Patient Home Nursing pages; Hospital Nursing Services & Nurse Dashboard/Visits/Calendar.
5. **Backend Processing:** `home-nursing` module segments routes cleanly across Super Admin, Hospital Admin, Nurse, and Patient roles.
6. **Data Involved:** `NursingService`, `NursingServiceOffering`, `HomeNursingBooking`.
7. **Related Modules:** `payments`, `notifications`, `staff`.
8. **Implementation Status:** **Implemented.**

### 7.12 Real-Time Notifications & Reminder Scheduler
1. **Purpose:** Deliver instant role-isolated alerts and scheduled appointment/drip reminders.
2. **Problem Solved:** Eliminates polling lag and keeps front desks, doctors, labs, nurses, and patients synchronized in real time.
3. **How It Works:** `notifications` maintains an active Server-Sent Events (`SSE`) client registry, pushes new database-backed `Notification` events only when `isNotificationAuthorizedForUser` passes, and pairs with a 5-minute background `reminder-scheduler` started on server boot.
4. **User Interaction:** Bell icon unread badges, toast popups, browser desktop notifications, optional audio chime, and Notifications history pages.
5. **Backend Processing:** Cross-tenant filtering ensures Patient notifications never leak internal hospital alerts, and Hospital B never receives Hospital A alerts.
6. **Data Involved:** `Notification`.
7. **Related Modules:** All booking, clinical, payment, and WhatsApp modules.
8. **Implementation Status:** **Implemented.**

### 7.13 Video Telemedicine Consultations
1. **Purpose:** Enable secure live audio/video consultations between authorized doctors and patients.
2. **Problem Solved:** Expands care beyond physical clinic walls while preserving slot governance and clinical follow-up.
3. **How It Works:** When `VideoService.validateConfig()` confirms LiveKit credentials, `POST /video/token` checks booking ownership/doctor assignment, issues participant-scoped LiveKit JWT tokens, tracks call status/duration via webhooks and `/video/end/:bookingId`, and logs consultation state in `VideoConsultation`.
4. **User Interaction:** Patient `VideoConsultationPage` and Doctor `DoctorVideoCallRoom` using `livekit-client`.
5. **Backend Processing:** `video` module enforces role and booking verification before minting room access tokens.
6. **Data Involved:** `VideoConsultation`, `OPBooking`.
7. **Related Modules:** `appointments`, `clinical`, `payments`.
8. **Implementation Status:** **Implemented (runtime active when LiveKit Cloud credentials are configured).**

### 7.14 Health Education AI (`MediQuee AI`)
1. **Purpose:** Provide accessible, bilingual (`en`/`te`) patient health education and symptom awareness guidance.
2. **Problem Solved:** Helps patients understand common symptoms and know when urgent care is needed without exposing PII/PHI.
3. **How It Works:** Sanitizes emails, phone numbers, and 10–12 digit identifiers before external LLM calls; checks for emergency keywords; cascades across Groq, Google Gemini, OpenRouter, and OpenAI-compatible providers; falls back automatically to an offline Clinical Knowledge Engine.
4. **User Interaction:** `/ai` chat interface in Patient Web app with follow-up suggestions and medical disclaimer.
5. **Backend Processing:** Stateless REST endpoints in `health-ai` plus provider diagnostic status tracking.
6. **Data Involved:** Ephemeral conversation payloads + sanitized educational responses.
7. **Related Modules:** `diseases`, `reference`.
8. **Implementation Status:** **Implemented (LLM providers depend on configured keys; offline Clinical Knowledge Engine always active).**

### 7.15 Online Payments, Settlements & Payouts
1. **Purpose:** Process patient payments and reconcile hospital financial payouts.
2. **Problem Solved:** Automates multi-service fee collection and settlement tracking across OP, video, lab, home sample, and home nursing.
3. **How It Works:** `PaymentsService` validates booking ownership (`assertBookingAccess`), creates Razorpay orders, verifies HMAC payment signatures, logs webhooks in `PaymentWebhookLog`, updates booking payment statuses, and feeds `Settlement` / `PayoutRecord` batches.
4. **User Interaction:** In-app checkout in Patient Web (plus Razorpay support inside Android WebView fallback); Hospital Payouts & Admin Transactions/Revenue/Settlements pages.
5. **Backend Processing:** `payments`, `payouts`, and `admin.finance` modules.
6. **Data Involved:** `PaymentTransaction`, `PaymentWebhookLog`, `Settlement`, `SettlementItem`, `SettlementAttachment`, `PayoutRecord`.
7. **Related Modules:** All 5 payable booking workflows.
8. **Implementation Status:** **Implemented (live gateway settlement depends on Razorpay credentials).**

### 7.16 Masked Telephony, WhatsApp Messaging, Reviews, Insurance & CMS
- **Masked Voice Calls (`exotel`):** Bridges `PATIENT_TO_HOSPITAL` and `HOSPITAL_TO_PATIENT` calls using Exotel CCM Programmable Connect (with Direct Connect fallback), cryptographically random correlation tokens, and AES-256-GCM encrypted numbers in `CallLog`. **Implemented (external credential dependent).**
- **WhatsApp Cloud Integration (`whatsapp`):** Sends OTPs, booking notifications, and drip reminders via Graph API `v21.0`. **Implemented (external credential dependent).**
- **Reviews & Moderation (`reviews`):** Post-service `ReviewInvitation` prompts, verified patient reviews, provider responses, flagging/reporting, moderation logs, and cached `ReviewAggregate` ratings. **Implemented.**
- **Insurance, Posters & FAQs (`insurance`, `home-posters`, `faqs`):** Super Admin managed policy directory, promotional home banners, and dynamic FAQs. **Implemented.**
- **Medicines Catalog (`medi-user/src/pages/Medicines.tsx`):** Search/detail UI exists on the frontend with an empty initial array and no backend API. **Partially Implemented.**

---

## Chapter 8 — Complete Workflow Explanations

### 8.1 Patient Registration and Login
1. Patient opens Patient Web/PWA or Android App and navigates to Login or Register.
2. **Password Flow:** Patient submits phone/credentials (`POST /auth/register` or `/auth/login`); rate limiter validates request frequency; Zod validates schema; password is verified via `bcryptjs`; server returns signed JWT.
3. **WhatsApp OTP / Password Reset Flow:** Client requests OTP (`POST /auth/whatsapp/send-otp` or `/auth/forgot-password/send-otp`), backend generates and stores OTP in `WhatsAppOtp` and dispatches via Meta WhatsApp API; patient verifies code (`verify-otp`) to authenticate or reset password.
4. Client stores JWT and loads `GET /auth/me` to establish session state.

### 8.2 Hospital Discovery
1. Patient Web requests browser geolocation or allows manual selection from regional localities (`KNOWN_LOCALITIES`).
2. Coordinates are reverse-geocoded via `/api/v1/public/reverse-geocode` (OpenStreetMap Nominatim), falling back cleanly to direct Nominatim or nearest known locality.
3. Patient browses hospitals, specialties, conditions, or tests; Haversine calculations and backend location filters rank matching approved providers within `25 km` (expandable to `50 km` / `100 km`).

### 8.3 OP Appointment Booking Workflow
```
[Patient Selects Specialty/Condition & Hospital]
        ↓
[Fetches Doctor Availability & Real-Time Schedule/Overrides]
        ↓
[Submits OP Booking -> POST /appointments -> OPBooking (PENDING)]
        ↓
[Optional Razorpay Order -> Payment Verification -> Webhook Sync]
        ↓
[SSE Notification Sent to Hospital Receptionist & Assigned Doctor]
        ↓
[Receptionist Check-In -> WAITING] -> [Doctor Opens -> IN_CONSULTATION] -> [Consultation Recorded -> COMPLETED]
```

### 8.4 Laboratory Booking Workflow
1. Patient selects diagnostic tests or `LabPackage` and chooses `WALK_IN` or `HOME_COLLECTION` (`LabBookingType`), picking an available lab date/slot (`LabSchedule`).
2. `POST /lab-bookings` creates `LabBooking` + `LabBookingItem` records (`REQUESTED` or `PAYMENT_PENDING` awaiting checkout).
3. Lab Admin / Hospital receives SSE alert and progresses status (`ASSIGNED` → `SAMPLE_COLLECTED` → `IN_LAB_PROCESSING` → `REPORT_UPLOAD_PENDING`).
4. Lab staff uploads the diagnostic PDF/image (`UploadReport`), storing it via `StorageService` (`PatientReport`) and marking the booking `REPORT_READY` / `COMPLETED`.
5. Patient receives notification and downloads the report securely via `/reports/:id/download`.

### 8.5 Prescription Workflow
1. During an active consultation (`OPBooking`), an authorized doctor records vitals, diagnosis, clinical notes, lab test orders, and medication line items (`DosageTiming`, dosage, duration).
2. `POST /clinical/consultations/:bookingId/record` wraps database writes atomically in a Prisma transaction, saves `Prescription` + `PrescriptionItem` rows, and generates a sanitized HTML prescription artifact stored via `StorageService`.
3. `POST /clinical/consultations/:bookingId/send-prescription` delivers/links the prescription to the patient, accessible from booking details and medical reports.

### 8.6 Video Consultation Workflow
1. Patient books a video consultation (`OPBooking` + `VideoConsultation`).
2. At consultation time, Doctor (in `DoctorVideoCallRoom`) or Patient (in `VideoConsultationPage`) calls `POST /video/token` with `bookingId`.
3. Backend verifies LiveKit config, authenticates user, validates booking ownership/assignment, and generates a participant-specific LiveKit access token.
4. Both parties connect via `livekit-client` WebRTC; LiveKit webhooks and `POST /video/end/:bookingId` synchronize call status and duration.

### 8.7 Hospital Staff Management Workflow
1. Hospital onboarding completes `Hospital` + `HospitalVerification` submission; Super Admin approves verification (`APPROVED`/`VERIFIED`), unlocking `VerifiedFacilityRoute`.
2. `HOSPITAL_ADMIN` accesses Staff Management in Hospital Portal, uploads optional license document (`/staff/upload-license`), and creates Doctor, Nurse, Receptionist, or Lab Admin accounts (`POST /staff`).
3. `HOSPITAL_ADMIN` configures per-role permissions via `PUT /permissions/roles/:role`, stored in `RolePermission` scoped to that `hospitalId`.

### 8.8 Notifications Workflow
1. Triggering events (booking created/cancelled, status changed, report ready, reminder scheduler tick) invoke `notifications.service`.
2. Service persists a `Notification` row with `hospitalId`, optional `userId`, `type`, and optional `metadata.targetRoles`.
3. Connected SSE streams (`GET /notifications/stream`) evaluate `isNotificationAuthorizedForUser` per subscriber:
   - Patients see only their own non-internal alerts.
   - Hospital staff see only alerts matching their `hospitalId` and role rules.
   - Super Admins receive platform-level operational notifications.
4. Client UI updates unread badge count, shows a toast, optionally plays an audio chime/desktop alert, and persists read state via `PATCH /notifications/:id/read` or `POST /notifications/read-all`.

---

## Chapter 9 — Technology Stack

*(Detailed package breakdown synchronized with `MediQuee_Technology_Stack.md`.)*

- **Frontend Applications:** React 19, Vite 8, TypeScript, React Router DOM 7, Tailwind CSS (v3 in Hospital Portal; v4 in Patient Web & Admin Portal), i18next / react-i18next (`en` & `te`), LiveKit Client SDK, Recharts (analytics charts), Framer Motion & React Hook Form + Zod (Hospital Portal), TanStack React Query & Axios (Hospital Portal), Vitest + Testing Library (Patient Web), `oxlint` across all web workspaces.
- **Mobile Application:** Android Gradle Plugin 9, Gradle 9, Java 17 bytecode, AndroidX Core KTX, Google `androidbrowserhelper` (Trusted Web Activity + fallback WebView), targeting API 36 (`minSdk 24`).
- **Backend & Database:** Node.js, Express 5, TypeScript 5, Prisma ORM (`prisma-client-js` + `@prisma/adapter-pg` + `pg`), PostgreSQL, Zod, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `morgan`, `date-fns`.
- **External Services & Infrastructure:** Supabase Storage (with local disk fallback), Razorpay, LiveKit Cloud, Exotel CCM Telephony, Meta WhatsApp Cloud API `v21.0`, Groq / Google Gemini / OpenRouter / OpenAI LLM cascade, OpenStreetMap Nominatim reverse-geocoding.

---

## Chapter 10 — System Architecture

### Multi-Tier Architecture & Communication
- **Presentation Tier:** Four active React SPAs/apps (`medi-user`, Android TWA wrapper pointing to Patient Web, `MediQuee Hospital`, `mediquee admin`) plus static `docs/` pages.
- **API Gateway / Security Boundary:** Reverse-proxied Express 5 application (`trust proxy: 1`) enforcing Helmet headers, CORS origin validation, IP rate limiting on auth endpoints, and Zod schema validation.
- **Authorization & Multi-Tenancy Boundary:** `authenticate` verifies JWTs and resolves authoritative `role` and `hospitalId` directly from PostgreSQL; all hospital queries enforce `hospitalId` isolation.
- **Async & Real-Time Channels:**
  - Outbound real-time push via HTTP **Server-Sent Events (SSE)** (`/notifications/stream`).
  - Bidirectional WebRTC audio/video via **LiveKit Cloud**.
  - Inbound signed webhooks from **Razorpay**, **LiveKit**, **Exotel CCM**, and **Meta WhatsApp**.
  - Background workers launched on server boot: doctor schedule override auto-reactivation and 5-minute booking/WhatsApp reminder scheduler.

---

## Chapter 11 — Backend and API Architecture

- **API Versioning & Prefixes:** Feature routers are registered under `/api/v1` (primary standard), `/v1`, and `/api` for backward compatibility, across **33 distinct domain modules**.
- **Layered Separation:** Each module is organized into `*.routes.ts` (middleware, rate limits, schema guards), `*.controller.ts` (HTTP parsing and standardized `{ success, data | error }` envelope), `*.service.ts` (core domain & Prisma transaction logic), and `*.schema.ts` (Zod validation).
- **Representative Verified Endpoints:**
  - `GET /api/v1/health`, `GET /api/v1/health/db`
  - `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `GET /api/v1/auth/me`
  - `POST /api/v1/auth/whatsapp/send-otp`, `POST /api/v1/auth/whatsapp/verify-otp`
  - `POST /api/v1/appointments`, `GET /api/v1/appointments/my`, `PATCH /api/v1/appointments/:id/status`
  - `POST /api/v1/clinical/consultations/:bookingId/record`, `GET /api/v1/clinical/patients/:patientId/history`
  - `POST /api/v1/lab-bookings`, `GET /api/v1/lab-bookings/my`, `PATCH /api/v1/lab-bookings/:id/status`
  - `GET /api/v1/reports`, `POST /api/v1/reports/upload`, `GET /api/v1/reports/:id/download`
  - `POST /api/v1/video/token`, `GET /api/v1/video/status/:bookingId`, `POST /api/v1/video/end/:bookingId`
  - `GET /api/v1/notifications/stream`, `GET /api/v1/notifications/unread-count`, `PATCH /api/v1/notifications/:id/read`
  - `POST /api/v1/payments/create-order`, `POST /api/v1/payments/verify`, `POST /api/v1/payments/webhook`
- **Error Handling & Security Logging:** Centralized `errorHandler` middleware normalizes HTTP error codes without exposing internal stack traces unnecessarily; `morgan` token masking strips query-string tokens/keys from access logs.

---

## Chapter 12 — Database Design

The relational PostgreSQL schema (`backend/prisma/schema.prisma`) comprises **50 models** and **17 enums** governed by foreign keys anchored to `Hospital.id` and `User.id`.

### Key Entities & Relationships
- **Tenancy & Governance:** `Hospital` (root tenant: `businessType`, contact, address, coordinates, verification status) owns `HospitalVerification`, `User` (staff linked via `hospitalId`), `Department`, `RolePermission` (mapped to global `Permission` definitions), `Lab`, `LabTest`, `LabPackage`, `NursingServiceOffering`, `OPBooking`, `LabBooking`, `HomeNursingBooking`, `Settlement`, `PayoutRecord`, `MarketingRequest`, and `MedicalCampRequest`.
- **Taxonomy & Discovery:** `PlatformSpecialty`, `PlatformCondition`, `Disease`, `PlatformLabDepartment`, `PlatformLabTest`.
- **Clinical & Consultation Records:** `DoctorSchedule`, `OPBooking`, `VideoConsultation`, `PatientVitals`, `Prescription`, `PrescriptionItem`, `DoctorLabOrder`, `PatientReport`.
- **Diagnostics & Home Care:** `LabSchedule`, `LabBooking`, `LabBookingItem`, `NursingService`, `HomeNursingBooking`.
- **Payments, Reviews & Comms:** `PaymentTransaction`, `PaymentWebhookLog`, `Settlement`, `SettlementItem`, `SettlementAttachment`, `PayoutRecord`, `Review`, `ReviewResponse`, `ReviewReport`, `ReviewModerationLog`, `ReviewAggregate`, `ReviewInvitation`, `Notification`, `WhatsAppOtp`, `WhatsAppMessageLog`, `CallLog`, `HomePagePoster`, `Faq`, `Insurance`.
- **Enums (17):** `Role`, `BusinessType`, `BookingStatus`, `RequestStatus`, `SpecimenType`, `LabBookingType`, `LabBookingStatus`, `DosageTiming`, `DoctorPresenceStatus`, `ReviewTargetType`, `ReviewBookingType`, `ReviewStatus`, `ResponseStatus`, `ReportStatus`, `ReviewInvitationStatus`, `CallDirection`, `CallStatus`.

---

## Chapter 13 — Security and Privacy

### Implemented Security Controls
1. **Authentication & Fail-Closed Secret Check:** JWT signature validation on protected routes paired with startup enforcement requiring strong JWT signing secret entropy in production (`>= 32` characters, rejecting development defaults).
2. **Authoritative Database Lookup on Every Request:** `authenticate` reloads `User.active`, `User.role`, and `User.hospitalId` from PostgreSQL so deactivated accounts or reassigned roles lose access immediately even before JWT expiry.
3. **Multi-Tenant Hospital Isolation & Patient Ownership:** Service queries scope hospital operations strictly via `req.user.hospitalId`; patient endpoints scope bookings, reports, and video tokens strictly to `req.user.id`.
4. **RBAC + Granular Hospital Permissions:** Two-tier authorization via `requireRole` + `requirePermission` backed by `RolePermission`.
5. **Auth Brute-Force Rate Limiting & Input Validation:** 15-minute IP window throttling (`max: 60`) on login, registration, and OTP endpoints, plus Zod schema enforcement across payloads.
6. **Webhook Signature Verification & Encrypted Call Privacy:** Raw body preservation (`req.rawBody`) enables HMAC checks on Razorpay/WhatsApp/LiveKit callbacks; Exotel `CallLog` phone numbers are encrypted with AES-256-GCM and call recording defaults strictly to `false`.
7. **AI PII/PHI Sanitization & XSS Protection:** `HealthEducationService` strips email/phone/ID patterns before calling external LLM APIs; digital prescription HTML escapes user/clinical strings (`escapeHtml`).
8. **HTTP Hardening:** Helmet headers, HSTS in production, strict origin-checked CORS, and sensitive query-param log redaction.

### Recommended Security Enhancements (Not Claims of Certification)
- MediQuee implements strong foundational engineering controls, though independent third-party penetration testing, formal HIPAA/DISHA/ISO-27001 audits, or SOC 2 certifications have **not** been independently verified in this workspace.
- **Recommended improvements:** Token revocation/refresh-token rotation (moving from 7-day access tokens to short-lived access tokens + refresh tokens), migration of SSE query-param auth tokens toward short-lived single-use stream tickets, and externalized centralized log aggregation/monitoring.

---

## Chapter 14 — External Services and Integrations

*(Active / configured vs fallback / unimplemented status strictly documented.)*

- **Active Core Infrastructure:** PostgreSQL database, Supabase Storage (with automatic local disk backup), OpenStreetMap Nominatim reverse-geocoding (with static locality & Haversine fallback).
- **Configurable External Gateways (Implemented End-to-End, Credential Dependent):**
  - **Razorpay:** Checkout order creation, signature check, webhook reconciliation.
  - **LiveKit Cloud:** Real-time WebRTC consultation rooms and server-minted participant JWTs.
  - **Exotel CCM:** Masked virtual-number patient–hospital voice bridging and status webhooks.
  - **Meta WhatsApp Cloud API:** OTP authentication codes, lifecycle alerts, and reminder drips.
  - **Health AI Providers:** Cascading multi-provider support (Groq, Google Gemini, OpenRouter, OpenAI-compatible) backed by an always-on offline Clinical Knowledge Engine.
- **Absent / Not Integrated:** Dedicated SMTP transactional email service and native Firebase Cloud Messaging (FCM) push notifications are not present in the inspected backend dependencies.

---

## Chapter 15 — UI/UX and Application Design

- **Design Language:** Healthcare technology aesthetic anchored around clean white cards (`#FFFFFF`), soft clinical ice-blue surfaces (`#F5F8FD`), deep slate typography (`#172B4D`), and MediQuee's royal blue (`#1769E0` / `#0047AB`) + medical teal (`#00A88F`) brand accents.
- **Patient Experience:** Mobile-first responsive layouts with bottom navigation on mobile viewports, desktop sidebar navigation, animated brand splash screen (`SplashScreen.tsx`, reduced-motion compliant), bilingual (`en`/`te`) switching, and SEO-friendly public service/specialty discovery prior to sign-in.
- **Hospital Staff Experience:** Role-segmented layouts (`AppLayout` vs `LabLayout`) preventing clinical clutter; dedicated Receptionist queue displays, Nurse calendars, Doctor OPD presence toggles, Framer Motion route transitions, Recharts operational dashboards, and verification shields guiding onboarding completion.
- **Admin Experience:** High-density `DataTable` views with date-range presets, `StatusBadge` pills, KPI cards, and split review/verification detail workflows.

---

## Chapter 16 — Strengths and Competitive Advantages

1. **Cohesive End-to-End Ecosystem:** Connects discovery, OP, video, diagnostic labs, home sample pickup, home nursing, payments, and settlements in one shared database rather than disconnected tools.
2. **Strict Multi-Tenant Authorization Model:** Authoritative DB user reload and `hospitalId` scoping protect facility isolation across shared APIs.
3. **Graceful External Dependency Fallbacks:** Offline Clinical Knowledge Engine fallback for Health AI, local disk backup fallback for Supabase Storage, Direct Connect fallback for Exotel CCM, and WebView fallback inside the Android TWA app minimize single-point external failures.
4. **Role-Tailored Interfaces:** Receptionists, nurses, lab admins, doctors, hospital admins, and patients each get purpose-built workflows rather than one generic dashboard.
5. **Real-Time Coordination:** Server-Sent Events keep receptionists, labs, doctors, and patients updated instantaneously without heavy WebSocket infrastructure overhead.

---

## Chapter 17 — Limitations and Improvement Opportunities

### Current Technical & Feature Limitations
- **Medicines Module:** Currently a frontend UI shell (`Medicines.tsx`) with an empty state array and no backend catalog, inventory, or ordering API.
- **No Transactional Email / Native Push:** Communication relies on in-app SSE, WhatsApp Cloud API, and browser alerts; there is no SMTP email fallback or native FCM push service.
- **Legacy Maintenance Artifacts & Unused Files:** Root directory and admin folders retain ad-hoc maintenance scripts and a legacy `AdvancedPlaceholders.tsx` file that is superseded by dedicated Admin pages.
- **Test Suite Gaps:** 4 booking-flow unit tests in the Patient Web suite currently fail and need synchronization; backend integration tests run as sequential `ts-node` scripts rather than an automated unified CI suite with coverage gating.
- **Single-Region Localization Scope:** UI translations currently cover English and Telugu (`en`, `te`); additional Indian languages are not yet populated.

### Scalability & Operational Dependencies
- Full monetization, video telemedicine, WhatsApp OTP, and masked calling depend on external cloud credentials and webhook reachability (Razorpay, LiveKit, Meta, Exotel).
- In-memory state (such as SSE connected client maps or per-process auth rate-limit tracking) works on a single Node instance and would require Redis/pub-sub adaptation for horizontal multi-instance scaling.

---

## Chapter 18 — Scalability and Future Roadmap

*(All items below represent future engineering opportunities and are **not** current implemented capabilities; no delivery timelines are implied.)*

1. **Horizontal Backend Scaling:** Introduce Redis pub/sub for SSE notification fan-out and distributed rate-limiting across multiple API instances behind a load balancer.
2. **E-Pharmacy Fulfillment:** Implement backend `Medicine` / `PharmacyOrder` models, prescription-to-cart conversion, and delivery tracking to activate the Patient `Medicines` module.
3. **Healthcare Interoperability:** Explore ABDM / ABHA health ID integration and HL7 FHIR standardized record exchange.
4. **Notification Channel Expansion:** Add transactional SMTP email delivery and native Android FCM push notifications for background alerts.
5. **Broader Regional Localization & Analytics:** Expand `i18next` bundles beyond English and Telugu and deepen hospital cohort/revenue forecasting.

---

## Chapter 19 — Use Cases and Real-World Scenarios

*(All examples below use strictly fictional scenarios.)*

1. **Patient Books an OP Appointment:** A patient opens MediQuee, allows location detection (resolved to a nearby city), searches for *General Medicine*, selects a verified hospital and morning doctor slot, pays via checkout, and receives an instant booking confirmation.
2. **Receptionist Coordinates Front-Desk Queue:** When the patient arrives, the receptionist opens the Check-In screen, confirms arrival (`PENDING` → `WAITING`), and updates the live OPD Queue screen so waiting patients see queue progress.
3. **Doctor Conducts Consultation & Issues E-Prescription:** The doctor switches OPD presence to `AVAILABLE_IN_OPD`, marks the visit `IN_CONSULTATION`, records vitals, diagnosis, two medications (`AFTER_FOOD`), and a blood test order, generating a downloadable digital prescription.
4. **Lab Admin Completes Diagnostic Order:** A laboratory administrator views the incoming test order, assigns home sample collection, transitions the booking through `SAMPLE_COLLECTED` and `IN_LAB_PROCESSING`, uploads the PDF report, and triggers an instant SSE notification to the patient.
5. **Hospital Admin Manages Staff Permissions:** A hospital administrator creates a new nurse account, uploads verification credentials, and enables nursing visit permissions while restricting financial payout access via `RolePermission`.
6. **Patient Attends a Video Consultation:** From *My Bookings*, a patient joins a scheduled LiveKit video room, consults remotely with the authorized doctor, and views the post-visit summary once the doctor closes the session.

---

## Chapter 20 — Conclusion

MediQuee demonstrates a thoughtfully structured, multi-tenant healthcare platform uniting patient discovery, outpatient consultations, LiveKit telemedicine, laboratory diagnostics, home nursing, clinical EHR, payments, masked telephony, and administrative governance on a cohesive TypeScript, React, Prisma, and PostgreSQL foundation. Its explicit database-verified role isolation, graceful fallbacks across external cloud services, and role-specific operational interfaces give clinics, diagnostic labs, and patients a strong foundation—while clearly documented gaps such as e-pharmacy backend completion, distributed SSE scaling, email/native push channels, and test suite stabilization provide a realistic roadmap for continued platform growth.

> **MediQuee — Connected digital healthcare built for patients, providers, and modern clinical operations.**
