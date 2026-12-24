# MailPilot Studio

MailPilot Studio is a self-hosted email campaign, audience management, and SMTP relay platform built with Node.js, Express, SQLite (`node:sqlite`), and Supabase Auth.

## Project Structure

```text
.
├── database/
│   └── supabase_schema.sql      # Reference PostgreSQL schema & RLS policies for Supabase
├── public/
│   ├── assets/                  # Self-hosted icons, fonts, Chart.js, SheetJS, Supabase SDK
│   ├── css/
│   │   ├── auth.css             # Login, register, and unsubscribe page styles
│   │   ├── dashboard.css        # Dashboard layout and chart styles
│   │   ├── foundation.css       # Design tokens, themes (light/dark), and base layout
│   │   ├── guide.css            # New-member onboarding guide styles
│   │   ├── plans.css            # Subscription plans & admin plan management styles
│   │   ├── styles.css           # Shared app components and composer/editor styles
│   │   └── workspace.css        # Sidebar shell, topbar, and workspace overrides
│   ├── js/
│   │   ├── auth.js              # Auth page helpers (password visibility, etc.)
│   │   ├── broadcast.js         # Batch email dispatch engine & live send log
│   │   ├── common.js            # Shared sidebar, auth guard, API client, state & campaigns
│   │   ├── guide.js             # Interactive onboarding checklist, provider tabs & copy buttons
│   │   ├── index.js             # Email composer logic & HTML generator
│   │   ├── members.js           # Member directory, groups, filtering & CSV/XLSX import
│   │   ├── plans.js             # Customer plan view & admin plan management
│   │   └── stats.js             # Open/send analytics and log viewer
│   ├── index.html               # Entry redirect to login.html
│   ├── login.html               # Sign-in and password recovery
│   ├── register.html            # Account registration
│   ├── unsubscribe.html         # Signed email preference / unsubscribe page
│   ├── dashboard.html           # Workspace overview & send trends
│   ├── guide.html               # Step-by-step onboarding guide & App Password setup
│   ├── composer.html            # Drag-free HTML email builder & code editor
│   ├── members.html             # Audience & group management
│   ├── broadcast.html           # Campaign sending console
│   ├── template.html            # Reusable email templates
│   ├── stats.html               # Delivery & open tracking analytics
│   ├── plans.html               # Subscription plans & monthly quota usage
│   ├── profile.html             # User profile & account overview
│   ├── setting.html             # SMTP configuration & workspace preferences
│   └── admin.html               # Admin panel (overview, campaigns, members, groups, plans, logs, health)
├── server/
│   ├── server.js                # Express API server, auth middleware, SMTP relay & static host
│   └── store.js                 # SQLite persistence (plans, quotas, contacts, campaigns, settings, mail events)
├── .env.example                 # Environment variable template
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

## Features

- **Workspace & Navigation**: Responsive collapsible sidebar with light/dark themes, self-hosted fonts and icons (no CDN dependencies at runtime).
- **Authentication & Access Control**: Verified Supabase JWT authentication on all API routes, with server-side admin verification via `ADMIN_EMAILS` or `app_metadata.role === 'admin'`.
- **Audience Management**: Create, edit, filter, group, soft-delete, restore, and bulk-import members (CSV/XLSX via SheetJS). Supports per-owner directories in SQLite alongside legacy Supabase `users` rows.
- **Email Composer & Templates**: Build responsive HTML emails with merge tags (`{{Name}}`, `{{Email}}`, `{{College}}`, `{{Phone}}`, `{{Group}}`, `{{unsubscribe_url}}`), custom styling, and direct HTML editing.
- **Broadcast & Tracking**: Batch-send emails through standard SMTP (Nodemailer) or Mailercloud REST API with configurable delay/batching, 1×1 open tracking pixels (`/track/open`), and HMAC-signed unsubscribe links.
- **Subscription Plans & Quotas**: SQLite-backed plan catalog, monthly UTC sending quotas, upgrade/renewal request workflow, and admin approval controls.
- **Security Hardening**: Helmet headers, CORS origin restrictions, rate limiting, AES-256-CBC encrypted SMTP credentials stored server-side, SSRF protection for SMTP hosts (`SMTP_ALLOWED_HOSTS` / default provider allowlist), and strict static allowlisting from `public/`.

## Prerequisites

- **Node.js `>= 22.5.0`** (uses built-in `node:sqlite`)
- **npm**
- A **Supabase** project (for Auth and optional legacy tables/audit logs)

## Quick Start

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` and fill in your values:

   ```bash
   cp .env.example .env
   ```

   | Variable | Required | Description |
   | --- | --- | --- |
   | `PORT` | No | HTTP port (default: `3000`) |
   | `NODE_ENV` | No | `development` or `production` (default: `production`) |
   | `SUPABASE_URL` | Yes | Your Supabase project URL |
   | `SUPABASE_ANON_KEY` | Yes | Supabase anon/public key (exposed via `/api/config`) |
   | `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side secret key (used for auth proxy, audit logs, and encryption) |
   | `TRACKING_BASE_URL` | Recommended | Public base URL used for open-tracking pixels and unsubscribe links |
   | `ALLOWED_ORIGINS` | No | Comma-separated CORS allowlist (empty allows same-origin only) |
   | `ADMIN_EMAILS` | No | Comma-separated admin email addresses |
   | `SMTP_ALLOWED_HOSTS` | No | Optional comma-separated SMTP host allowlist (defaults to common providers) |
   | `MAILPILOT_DB` | No | Path to SQLite database file (default: `~/.mailpilot/mailpilot.sqlite`) |
   | `CAMPAIGN_STORAGE` | No | `sqlite` (default) or `supabase` |
   | `PREFERENCE_SECRET` | No | Optional HMAC secret for unsubscribe tokens (falls back to `SUPABASE_SERVICE_ROLE_KEY`) |

   > Never expose `SUPABASE_SERVICE_ROLE_KEY` or `.env` in client-side code or version control.

3. **Set up Supabase tables (optional / for audit logs & legacy records)**

   Run [`database/supabase_schema.sql`](database/supabase_schema.sql) in your Supabase SQL Editor if you need the `users`, `auditLogs`, or `campaigns` tables.

4. **Start the server**

   ```bash
   npm start
   ```

   Open `http://localhost:3000` (redirects to `login.html`).

## API Overview

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/config` | `GET` | Public | Returns `supabaseUrl` and `supabaseAnonKey` |
| `/api/members` | `GET` / `POST` | Bearer | List or save contacts |
| `/api/members/:id` | `DELETE` | Bearer | Soft-delete or hard-delete (admin) a contact |
| `/api/campaigns` | `GET` / `POST` | Bearer | List or upsert campaigns (`?all=true` for admins) |
| `/api/campaigns/:id` | `DELETE` | Bearer | Delete a campaign owned by the user |
| `/api/settings` | `GET` / `POST` | Bearer | Read/save per-account settings (SMTP password masked) |
| `/api/settings/test` | `POST` | Bearer | Verify SMTP connectivity |
| `/api/logs` | `GET` / `POST` | Bearer | Read/write Supabase audit logs |
| `/api/subscription` | `GET` | Bearer | Current plan, available plans, and monthly usage |
| `/api/subscription/request` | `POST` | Bearer | Request or cancel a plan change |
| `/api/admin/plans` | `GET` / `POST` | Admin | View all accounts/plans or create/update plans |
| `/api/admin/subscriptions` | `POST` | Admin | Approve, decline, or assign a user's plan |
| `/send` | `POST` | Bearer | Send one email with quota tracking, pixel & unsubscribe URL |
| `/stats` | `GET` | Bearer | Fetch send/open/click metrics and event logs |
| `/clear-stats` | `POST` | Bearer | Hide event logs (does not refund monthly quota) |
| `/track/open` | `GET` | Public | Returns 1×1 transparent GIF and records open event |
| `/api/unsubscribe` | `POST` | Signed token | Unsubscribe a recipient |
| `/api/resubscribe` | `POST` | Signed token | Resubscribe a recipient |

## New Member Onboarding Guide

An interactive onboarding guide is built directly into the app at **`/guide.html`** (linked as **Guide** in the sidebar and **Getting started guide** on the Dashboard). It covers:

- **Interactive setup checklist** (progress saved in browser `localStorage`)
- **What you can do** across Dashboard, Members, Composer, Templates, Broadcast, Analytics, Settings, and Plans
- **7-step campaign workflow** from account verification to tracking opens & unsubscribes
- **App Password & SMTP setup** with copyable host/port settings for **Gmail**, **Outlook / Office 365**, **Zoho Mail** (`smtp.zoho.com` / `smtp.zoho.in`), and **SendGrid / Mailgun / Mailercloud / AWS SES**
- **Copyable merge tags** (`{{Name}}`, `{{Email}}`, `{{College}}`, `{{Phone}}`, `{{Group}}`, `{{unsubscribe_url}}`)
- **Troubleshooting FAQ** (`535` auth error, `SMTP host is not allowed`, `PLAN_LIMIT`, spam/deliverability tips)

## Deployment

- **Single server (Render, Railway, VPS)**:
  - Build command: `npm install`
  - Start command: `npm start`
  - Mount a persistent volume and set `MAILPILOT_DB` so SQLite data survives restarts.
  - Set `TRACKING_BASE_URL` and all required Supabase environment variables.

## Troubleshooting

- **Port already in use (`EADDRINUSE`)**
  - PowerShell: `Stop-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess -Force`
  - Linux / macOS: `fuser -k 3000/tcp`
- **SMTP host rejected**: Add your SMTP hostname to `SMTP_ALLOWED_HOSTS` in `.env` (must resolve to a public IP address).
- **SQLite unavailable**: Ensure you are running Node.js `>= 22.5.0` (`node -v`).
