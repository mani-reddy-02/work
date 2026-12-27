# MediQuee Hospital — Google Play Store Submission Guide

## 1. Build Artifacts & Signing
- **Package Name (`applicationId`)**: `in.mediquee.hospital`
- **Version**: `1.0.0` (`versionCode: 1`)
- **SDK Levels**: `minSdk = 24`, `targetSdk = 36`, `compileSdk = 36`
- **Play Store Upload Bundle (AAB)**: `d:\work\medi-hospital-android\app\build\outputs\bundle\release\app-release.aab`
- **Direct Testing / Sideload APK**: `d:\work\medi-hospital-android\app\build\outputs\apk\release\app-release.apk`
- **Upload Keystore**: `d:\work\medi-hospital-android\keystore\mediquee-hospital-upload.jks` (credentials in `keystore.properties` — kept out of git)
- **Upload Certificate SHA-256**: `14:90:35:91:38:E6:19:77:7C:83:41:97:09:69:5D:FB:28:33:10:93:28:BD:A2:A1:1C:99:85:42:B4:5E:00:99`

> **After Play Console creates your Google Play App Signing key**: Copy the **App signing key certificate SHA-256** from Play Console -> Setup -> App signing, and add it to `https://mediquee.in/.well-known/assetlinks.json` (`medi-user/public/.well-known/assetlinks.json`) alongside the upload key SHA-256 so Android App Links verify cleanly. (Note: the app itself runs in a dedicated full-screen app shell and never displays a browser URL bar regardless of App Links verification.)

## 2. Play Console Store Listing Fields
- **App Name**: `MediQuee Hospital`
- **Default Language**: `English (India) – en-IN`
- **Category**: `Medical` (or `Business`)
- **Tags**: `Medical`, `Health & Fitness`, `Clinic Management`
- **Contact Email**: `mediqueetech@gmail.com`
- **Contact Phone**: `+91 8331045500`
- **Website**: `https://hospital.mediquee.in`
- **Privacy Policy URL**: `https://mediquee.in/hospital/privacy-policy` (also mirrored at `https://hospital.mediquee.in/privacy-policy`)
- **Short Description (<= 80 chars)**:
  `Partner portal for hospitals, doctors, labs & nurses on MediQuee Healthcare.`
- **Full Description**:
  > **MediQuee Hospital** is the official clinical operations and facility management app for verified partner hospitals, clinics, specialist doctors, nurses, receptionists, and diagnostic laboratories on the **MediQuee** network.
  >
  > **Key Capabilities by Role:**
  > - **Hospital Admins**: Manage departments, doctor availability, lab test catalogs, home nursing packages, verification credentials, counter (`Pay at Hospital`) collections, and payouts.
  > - **Doctors**: Manage live OP token queues, conduct HD video telemedicine consultations, capture vitals, and issue digital e-prescriptions.
  > - **Receptionists**: Walk-in check-in, real-time queue coordination, and nursing/OP appointment scheduling.
  > - **Home Nurses**: Track assigned home visits, arrival status, masked patient calling, and visit completion.
  > - **Diagnostic Laboratories**: Manage walk-in orders, home sample collection phlebotomists, slot capacities, and upload PDF/image diagnostic reports.

## 3. Store Graphic Assets (`d:\work\medi-hospital-android\store-assets\`)
- **App Icon (512 x 512 PNG)**: `store-assets/app-icon-512x512.png`
- **Feature Graphic (1024 x 500 PNG)**: `store-assets/feature-graphic-1024x500.png`
- **Phone / Tablet Screenshots**: Capture 2+ phone screenshots (`1080x1920` or `9:16`) of the Partner Login, Hospital Dashboard, OP Queue, and Lab Reports screens directly inside the running app.

## 4. App Access, Permissions & Data Safety Disclosures
- **App Access (Review Credentials)**: Provide a demo Hospital Admin / Doctor / Lab email + password in Play Console -> App content -> App access so Google reviewers can sign in past `https://mediquee.in/hospital/login`.
- **Permissions Rationale**:
  - `INTERNET`: Connects to MediQuee clinical APIs and live portal.
  - `CAMERA` & `RECORD_AUDIO` (`required="false"`): Requested at runtime only when a doctor starts a telemedicine video consultation (`onPermissionRequest`) or uploads facility verification documents.
- **Data Safety**: Data encrypted in transit (HTTPS/TLS only, `usesCleartextTraffic="false"`). Account deletion & partner offboarding support via `mediqueetech@gmail.com` / `+91 8331045500`.
