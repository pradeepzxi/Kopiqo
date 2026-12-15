# Kopiqo — Campus PDF Printing & Delivery PWA

Installable Progressive Web App and full-stack web platform for college students to upload PDFs, calculate print pricing, choose scheduled campus delivery slots (Morning or Pre-9 PM), pay via Admin-uploaded QR, and track printout fulfillment.

## Core Routes
- `/` — Landing page & PWA install gateway (`Install App` via `beforeinstallprompt` + iOS/Android install guide, and `Open Web App`)
- `/print` — Student printing workspace (multi-PDF browser page counter via `pdf-lib`, Simplex/Duplex sheet math, `PG` vs `Uni` (`LC1`/`LC2` Morning-only) rules, QR display, payment screenshot upload, and token-scoped recent order tracking)
- `/admin` — Server-authenticated operator dashboard (Orders & PDF download, Pricing & Payment QR upload, Slot & Schedule management)

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `pdf-lib`, `lucide-react`
- **Backend**: Express, Multer, Node built-in SQLite (`node:sqlite`), `pdf-lib` server verification, `scrypt` password hashing, `HttpOnly` + `SameSite=Strict` cookie sessions

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure server environment variables:
   ```bash
   cp .env.example .env
   npm run hash-password
   ```
   Set `KOPIQO_ADMIN_USERNAME`, `KOPIQO_ADMIN_PASSWORD_HASH`, and a random 64-character `KOPIQO_SESSION_SECRET` inside `.env`.

3. Build and run:
   ```bash
   npm run build
   npm start
   ```
   Or run development mode (API + Vite):
   ```bash
   npm run dev
   ```
