# MediQuee — Technology Stack & External Integration Reference

## 1. Platform Overview

MediQuee is an integrated digital healthcare management platform composed of:
1. **Unified Backend API Service** (Node.js + Express + TypeScript + Prisma + PostgreSQL)
2. **Patient Web Application & Progressive Web App (PWA)** (React + Vite + TypeScript + Tailwind CSS)
3. **Android Mobile Application** (Trusted Web Activity + WebView fallback in Java)
4. **Hospital, Laboratory & Clinical Staff Portal** (React + Vite + TypeScript + Tailwind CSS)
5. **Super Admin Governance Portal** (React + Vite + TypeScript + Tailwind CSS)
6. **Static Compliance & Legal Documentation Site** (HTML5 + CSS3)

---

## 2. Frontend Technology Stack

| Application | Framework & Build | Core Dependencies | Styling, Forms & Data |
| :--- | :--- | :--- | :--- |
| **Patient Web & PWA** | React 19, TypeScript, Vite 8 | React Router DOM 7, i18next & react-i18next (with browser language detector), LiveKit Client SDK | Tailwind CSS 4, `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority` |
| **Hospital & Lab Portal** | React 19, TypeScript, Vite 8 | React Router DOM 7, TanStack React Query 5, Axios, i18next & react-i18next, LiveKit Client SDK | Tailwind CSS 3, Framer Motion, Recharts, React Hook Form + Zod resolvers, `lucide-react` |
| **Super Admin Portal** | React 19, TypeScript, Vite 8 | React Router DOM 7, `date-fns` | Tailwind CSS 4, Recharts, `lucide-react` |
| **Android Mobile App** | Android Gradle Plugin 9, Gradle 9, Java 17 (SDK 24–36) | AndroidX Core KTX, Google `androidbrowserhelper` (Trusted Web Activity) | Native Android resources (`ic_launcher`, Digital Asset Links, FileProvider) |

### Frontend Testing & Code Quality
- **Linting:** `oxlint` across all three web applications.
- **Unit & Integration Testing (Patient Web):** Vitest, `jsdom`, Testing Library (`@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`).
- **PWA & SEO Tooling:** Custom Service Worker offline shell caching, Web App Manifest, Schema.org JSON-LD (`WebSite` and `MedicalOrganization`), `robots.txt`, and `sitemap.xml`.

---

## 3. Backend Technology Stack

| Layer | Technology | Role in MediQuee |
| :--- | :--- | :--- |
| **Runtime & Language** | Node.js, TypeScript | Strictly typed service, controller, middleware, and validation layers |
| **HTTP Framework** | Express 5 | Modular REST routing (`/api/v1`, `/v1`, `/api`), file proxy endpoints, and SSE streaming |
| **ORM & Database Driver** | Prisma ORM (`prisma-client-js`), `pg`, `@prisma/adapter-pg` | Type-safe PostgreSQL access, schema migrations, transactions, and tenant-scoped queries |
| **Database** | PostgreSQL | Relational multi-tenant data store (50 models, 17 enums) |
| **Authentication & Security** | `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit` | Stateless JWT verification paired with authoritative DB lookups, password hashing, security headers, CORS allowlisting, and IP rate limiting |
| **Input Validation** | Zod | Strict request schema validation and boot-time environment validation |
| **Logging & Utilities** | `morgan`, `date-fns` | Access logging with automated query-token redaction and date manipulation |
| **Automated Testing** | TypeScript integration & security suites (`ts-node`) | Workflow verification across booking, clinical, diagnostics, payments, telephony, and OWASP controls |

---

## 4. External Services & Cloud Integrations

| Service / Provider | Category | Used In | Role & Status |
| :--- | :--- | :--- | :--- |
| **PostgreSQL (Pooled + Direct)** | Relational Database | Backend | **Active:** Primary transactional database for all platform entities. |
| **Supabase Storage (+ Local Disk)** | Object & File Storage | Backend | **Active (Dual-Mode):** Stores patient reports, facility/staff licenses, avatars, and settlement attachments; automatically writes local backups and proxies downloads cleanly. |
| **Razorpay** | Payment Gateway | Backend, Patient Web | **Active / Configurable:** Creates checkout orders, verifies HMAC payment signatures, and processes webhooks across 5 booking types (`OP_BOOKING`, `VIDEO_CONSULTATION`, `LAB_BOOKING`, `HOME_SAMPLE`, `HOME_NURSING`). |
| **LiveKit Cloud** | Real-Time WebRTC Video | Backend, Patient Web, Hospital Portal | **Active / Configurable:** Issues scoped doctor/patient video room JWTs, manages virtual consultation rooms, and handles room status webhooks. |
| **Exotel CCM Programmable Connect** | Cloud Voice Telephony | Backend, Patient Web, Hospital Portal | **Active / Configurable:** Bridges privacy-masked voice calls between patients and hospitals via virtual numbers, correlation tokens, encrypted call logs, and Direct Connect fallback. |
| **Meta WhatsApp Cloud API** | Messaging & OTP | Backend | **Active / Configurable:** Sends WhatsApp OTP verification codes, password-reset OTPs, booking lifecycle alerts, and reminder drips; receives verified webhooks. |
| **Groq / Google Gemini / OpenRouter / OpenAI** | Generative AI Cascade | Backend, Patient Web | **Active / Configurable (with Fallback):** Powers bilingual (`en`/`te`) health education chat with regex PII/PHI redaction and emergency keyword detection; falls back automatically to an offline Clinical Knowledge Engine. |
| **OpenStreetMap Nominatim + Haversine** | Reverse Geocoding & Distance | Backend, Patient Web | **Active:** Resolves browser geolocation to city/locality labels with fallback to predefined regional coordinates and Haversine radius calculations. |
| **Email / Push Gateways** | Transactional Email / Mobile Push | — | **Not Implemented:** No SMTP/email provider (e.g., Nodemailer/SendGrid) or native FCM push service is integrated in the current backend; notifications use in-app SSE, Web Audio chimes, browser desktop notifications, and WhatsApp. |
