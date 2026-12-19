# CivicPulse Kolkata

**Snap a photo on Android, iOS, or Web → Auto-generate a formal civic grievance report → Submit to Kolkata civic authorities (KMC Portal schema, with automatic worst-case SMTP email fallback + KMC WhatsApp Helpdesk link).**

---

## Monorepo Structure

```text
civicPulse/
├── apps/
│   ├── api/        # Fastify + TypeScript backend (Vision AI, Auth, KMC Portal + Email Fallback)
│   ├── web/        # Next.js 15 PWA Web App (WebRTC getUserMedia camera, GPS, Auth, History)
│   └── mobile/     # Expo (React Native) Android & iOS App (expo-camera, expo-location, Apple/Google/OTP/Guest)
├── packages/
│   └── shared/     # Shared Zod schemas, all 16 KMC Boroughs & 144 Wards, formatters, API SDK
├── docker-compose.yml  # Local Mailpit (SMTP inspector) + optional PostgreSQL
├── LICENSE-MIT
├── LICENSE-APACHE
└── NOTICE
```

## Key Features

1. **Cross-Platform Phone Camera & GPS Capture**
   - **Android & iOS (`apps/mobile`)**: Native rear/front camera via `expo-camera`, GPS tagging via `expo-location`, gallery fallback via `expo-image-picker`.
   - **Web App (`apps/web`)**: Live camera via `navigator.mediaDevices.getUserMedia` (`environment` facing mode) + native camera/file upload fallback and Geolocation API.
2. **Automatic Vision AI Grievance Report Generation**
   - Sends the captured photo + GPS coordinates to `/api/v1/reports/analyze`.
   - Uses **Gemini Vision** (`GEMINI_API_KEY`) or **OpenAI Vision** (`OPENAI_API_KEY`) — with an automatic local heuristic fallback when no API key is set — to generate a structured Kolkata civic report (headline, formal description, KMC department, subcategory, severity, and Ward 1–144 / Borough I–XVI mapping).
3. **Kolkata Civic Authorities Submission Pipeline (Portal → Worst-Case Email Fallback)**
   - **Primary Channel**: Formats the grievance into the exact **Kolkata Municipal Corporation (KMC)** portal schema (Complainant Name, Communication Address, Ward No. 1–144, Borough I–XVI, Contact, Email, Department Code, Landmark, Description, Photo) and submits via `portal_api` or `playwright` web-form adapter (respecting CAPTCHA/anti-bot gates without bypassing them).
   - **Automatic Worst-Case Email Fallback**: If portal submission is unavailable, fails, or encounters a CAPTCHA, automatically sends a formal HTML + plain-text email with the captured photograph attached and Google Maps GPS pin to the mapped KMC Borough Executive Engineer (`eec_br<roman>@kmcgov.in` / `ee_bldg_<n>@kmcgov.in`) and Municipal Commissioner (`mc@kmcgov.in`) via SMTP (`nodemailer`).
   - **WhatsApp Helpdesk Backup**: Generates a pre-filled deep link for KMC's official WhatsApp Helpdesk (`+91 83359 88888`).
4. **Flexible Reporter Identity & Authentication**
   - **Guest Mode with Fictitious Name**: File immediately using a custom or auto-generated realistic Kolkata alias (no account required).
   - **OTP Login**: 6-digit SMS (Twilio) or Email (SMTP) OTP verification (prints OTP in dev console by default).
   - **Google Sign-In**: Verified on the backend against Google's OAuth JWKS.
   - **Sign in with Apple**: Native iOS Sign in with Apple (`expo-apple-authentication`) + Web Apple JS SDK, verified against Apple's JWKS.

---

## Quick Start

### Prerequisites
- **Node.js >= 20** and **pnpm >= 9** (`brew install node pnpm`)
- Optional: **Docker** for Mailpit (to inspect fallback emails locally at `http://localhost:8025`)

### 1. Install & Configure
```bash
cp .env.example .env
pnpm install
```

### 2. Start Local Mailpit (Optional SMTP Inbox for Email Fallback Testing)
```bash
docker compose up -d mailpit
```

### 3. Run API, Web, and Mobile
```bash
# Start backend API (http://localhost:4000)
pnpm dev:api

# Start Next.js web app (http://localhost:3000)
pnpm dev:web

# Start Expo for Android & iOS
pnpm dev:mobile
```

### 4. Testing & Typechecking
```bash
pnpm typecheck
pnpm test
```

> **Safety Note:** `CIVIC_SUBMISSION_MODE` defaults to `dry_run` in `.env.example` so local testing does not send test complaints to real Kolkata municipal officials. Set `SMTP_FALLBACK_OVERRIDE_TO=you@example.com` when testing real SMTP fallback delivery.

---

## Copyright & License

Copyright (c) 2026 **Agnish Ghosh**.

Licensed under either of:

- **MIT License** ([LICENSE-MIT](./LICENSE-MIT))
- **Apache License, Version 2.0** ([LICENSE-APACHE](./LICENSE-APACHE))

at your option.
