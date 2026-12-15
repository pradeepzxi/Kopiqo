# Kopiqo — Campus PDF Printing & Delivery PWA

Installable Progressive Web App and full-stack web platform for college students to upload PDFs, calculate print pricing, choose scheduled campus delivery slots (Morning or Pre-9 PM), pay via Admin-uploaded QR, and track printout fulfillment.

## Core Routes
- `/` — Landing page & PWA install gateway (`Install App` via `beforeinstallprompt` + iOS/Android install guide, and `Open Web App`)
- `/print` — Student printing workspace (multi-PDF browser page counter via `pdf-lib`, Simplex/Duplex sheet math, `PG` vs `Uni` (`LC1`/`LC2` Morning-only) rules, QR display, payment screenshot upload, and token-scoped recent order tracking)
- `/admin` — Server-authenticated operator dashboard (Orders & PDF download, Pricing & Payment QR upload, Slot & Schedule management)

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `pdf-lib`, `lucide-react`
- **Backend**: Express, Multer, `pdf-lib` server verification, `scrypt` password hashing, `HttpOnly` + `SameSite=Strict` cookie sessions
- **Storage**: Local atomic JSON + private disk storage locally, or **Supabase PostgreSQL + Private Storage Buckets** in Vercel Serverless production (`src/lib/storage/supabaseSchema.sql`)

## Vercel Deployment Setup

`vercel.json` and `api/index.ts` configure SPA routing (`/print`, `/admin`) and serverless `/api/*` endpoints automatically when connected to GitHub.

Add these **Environment Variables** in Vercel → **Project Settings → Environment Variables** (Production & Preview):
1. `KOPIQO_ADMIN_USERNAME` — your chosen admin username (e.g. `kopiqo_admin`)
2. `KOPIQO_ADMIN_PASSWORD_HASH` — run `npm run hash-password` locally and paste the `scrypt$...` output
3. `KOPIQO_SESSION_SECRET` — a random 64-character hex secret
4. *(Recommended for persistent orders/files on Vercel)*:
   - Run `src/lib/storage/supabaseSchema.sql` in your Supabase SQL Editor
   - Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel Environment Variables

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
   Set `KOPIQO_ADMIN_USERNAME`, `KOPIQO_ADMIN_PASSWORD_HASH`, and `KOPIQO_SESSION_SECRET` inside `.env`.

3. Build and run:
   ```bash
   npm run build
   npm start
   ```
   Or run development mode (API + Vite):
   ```bash
   npm run dev
   ```
