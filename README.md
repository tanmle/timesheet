# MyDay & Back-Office

Internal timesheet, payroll, invoicing, CV builder, and Telegram bot built with **Next.js 16**, **React 19**, and **Supabase**.

## Features

- **Timesheet (`/add`)**: Calendar-based monthly hour logging with atomic saves (`save_time_entries` RPC) and database-level protection so paid hours cannot be overwritten or deleted.
- **Payroll (`/payroll`, `/payroll/run`)**: Hourly (USD × exchange rate) and prorated fixed-salary payouts, VietQR payment codes, PDF payslips, immutable paid runs, and `payroll_audit` logging.
- **Invoicing (`/invoice`)**: Generate PDF invoices either from a Clockify `.xlsx` export or directly from logged `time_entries`, with invoice history and paid/unpaid tracking.
- **CV Builder (`/cv`)**: Multi-theme CV editor with live preview, PDF export, and one-click import of logged project hours from timesheets.
- **Telegram Integration (`/api/telegram/webhook`, `/api/cron/remind`)**: Upload `.xlsx` worklogs via Telegram to receive a PDF invoice, plus bi-weekly reminder notifications.
- **2FA & Credentials Vault (`/2fa`, `/credentials`, `desktop/`)**: Zero-knowledge AES-256-GCM + ECDH P-256 vault for TOTP codes and credentials with team sharing, recovery key unlock, atomic passphrase rotation, Supabase Realtime sync, and a Windows Tauri 2 desktop app (`desktop/`).

## Setup

### 1. Install dependencies

```bash
yarn install
```

### 2. Environment variables

Create `.env.local` with:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# App URL (used in notification links)
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Telegram (optional)
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
TELEGRAM_WEBHOOK_SECRET=

# Cron security (required for /api/cron/remind)
CRON_SECRET=
REMINDER_ANCHOR_DATE=2026-09-28

# Invoice defaults (optional — keeps personal/bank info out of source control)
INVOICE_SENDER_NAME=
INVOICE_BILL_TO=
INVOICE_HOURLY_RATE=
INVOICE_MAX_HOURS=
INVOICE_BANK_NAME=
INVOICE_BANK_ADDRESS=
INVOICE_BANK_ROUTING=
INVOICE_BANK_ACCOUNT=
INVOICE_PROJECT_MAPPING={"FITRADIO 2":"FitRadio"}
```

### 3. Database migrations

Apply the SQL files in `supabase/migrations/` in chronological order against your Supabase Postgres database (do **not** use `supabase/schema.sql`, which is kept only for historical reference).

### 4. Run locally

```bash
yarn dev
```

## Scripts

- `yarn dev` — start Next.js dev server
- `yarn build` — production build
- `yarn lint` — run ESLint
- `yarn typecheck` — run `tsc --noEmit`
- `yarn test` — run Vitest unit tests

## Deployment & Cron

- `.github/workflows/ci.yml` runs lint, typecheck, unit tests, and `next build` on pushes and PRs.
- `vercel.json` triggers `/api/cron/remind` every Monday at 02:00 UTC (09:00 UTC+7) and uses `ignoreCommand` to skip web redeploys when only `desktop/` or `docs/` changed.
- `.github/workflows/uptime.yml` probes the Supabase/app endpoints every 10 minutes and alerts via Telegram on downtime.

## Desktop App (`desktop/`) & Release

The Windows desktop companion app lives in `desktop/` (Tauri 2 + Rust + Vite/React) and has its own `package.json` and Cargo workspace (`desktop/src-tauri/`).

### Local development

```bash
cd desktop
npm install
npm run tauri dev
```

### Desktop tests

```bash
cd desktop/src-tauri
cargo test --workspace
```

### Automated GitHub Release

`.github/workflows/release-desktop.yml` builds the Windows app (`MyDayVault-windows-x64-portable.exe`, NSIS `.exe`, and `.msi`), runs `cargo test --workspace`, generates categorized release notes, and publishes a GitHub Release:

1. **Via tag push** (recommended):
   ```bash
   # Bump version in desktop/package.json and desktop/src-tauri/tauri.conf.json first
   git tag vault-v0.1.0
   git push origin vault-v0.1.0
   ```
2. **Via manual trigger**: GitHub → **Actions** → **Release MyDay Vault Desktop** → **Run workflow** (optionally specify a version; otherwise uses `desktop/package.json`).

*(Optional)* Configure `MYDAY_SUPABASE_URL` and `MYDAY_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`) in GitHub Repository Secrets to bake the Supabase endpoint into the release binary. If omitted, users enter them once under **Server Settings** on first login.
