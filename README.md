<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero-still.svg">
  <img src="docs/hero.svg" width="100%" alt="MailPilot Studio — Full 3D Email Workspace. Give your emails wings.">
</picture>

<div align="center">

**[Open MailPilot](https://www.mailpilot.cv) · [Quick Start](#quick-start) · [Features](#features) · [IAM & Security](#iam--security) · [Deployment](#deployment)**

![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-2453dd?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-152a51?style=for-the-badge&logo=express&logoColor=white)
![Supabase](https://img.shields.io/badge/Auth_%26_DB-Supabase-148155?style=for-the-badge&logo=supabase&logoColor=white)
![SQLite](https://img.shields.io/badge/Storage-SQLite_%2B_app__kv-1568ad?style=for-the-badge&logo=sqlite&logoColor=white)
![PWA](https://img.shields.io/badge/Web_App-Installable_PWA-7849cd?style=for-the-badge)

</div>

# MailPilot Studio

MailPilot Studio is a modern, full-featured email campaign workspace for designing responsive HTML emails, managing isolated contact lists, sending over **1-click OAuth HTTPS port 443** (Gmail, Outlook, Zoho), automating sequences, and tracking real opens & clicks — free to run.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/features-3d-still.svg">
  <img src="docs/features-3d.svg" width="100%" alt="Six core 3D modules: Composer Pro, 1-Click OAuth, Live Analytics, Automations, 4-Role IAM, and Strict Isolation.">
</picture>

## Campaign Workflow

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/workflow-still.svg">
  <img src="docs/workflow.svg" width="100%" alt="Connect a sender, grow your list, design an email, schedule delivery and learn from results.">
</picture>

## Production Architecture

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/architecture-3d-still.svg">
  <img src="docs/architecture-3d.svg" width="100%" alt="Vercel Frontend communicates with Render API Server, backed by Supabase Auth/Postgres/app_kv and HTTPS 443 email providers.">
</picture>

## Interactive Workspace & Admin Dashboard Overview

```mermaid
flowchart LR
  subgraph L["Public Landing (landing.html)"]
    H["Hero + Dark Mode"] --> C["Before / Today / Future Comparison"] --> F["Interactive Filtered FAQ"]
  end

  subgraph W["User Workspace (13+ tools)"]
    D["Overview (dashboard.html)"]
    CM["All Campaigns (campaigns.html)"]
    CO["Composer (composer.html)"]
    BR["Broadcast (broadcast.html)"]
    TP["Templates (template.html)"]
    ST["Analytics Charts (stats.html)"]
  end

  subgraph A["Admin Panel (admin.html)"]
    OP["Operations: Overview · Users · Plans · Campaigns · Groups"]
    RV["Revenue: Payments & MRR · Coupons · Sponsorships"]
    CS["Content: Templates · Announcements · Support Tickets"]
    GV["Governance: Security · Audit Logs · IAM · Platform Settings"]
  end

  L --> W
  W --> API["Express API + SQLite + Supabase"]
  A --> API
```

### What's Inside

| Area | Page | Key Capabilities |
| --- | --- | --- |
| **Landing Page** | `landing.html` / `index.html` | Light/Dark mode toggle, pilot mascot hero, live dashboard mockup, bento features, Before/Today/Future Mail Validity comparison, filtered FAQ accordion, minimal footer |
| **Campaigns Hub** | `campaigns.html` | Search, status tabs (`Draft`, `Scheduled`, `Completed`, `Failed`), live counts, Open, Duplicate, Delete |
| **Composer & Templates** | `composer.html` / `template.html` | AI assistant, merge-tag personalization, live desktop/mobile preview, reusable templates |
| **Analytics Dashboard** | `stats.html` | Interactive Chart.js timeline bar chart, centered success-rate doughnut, campaign comparison chart, CSV export |
| **Admin Operations** | `admin.html` | Fixed single-sidebar shell with **Payments & Revenue**, **Coupons**, **Sponsorships**, **Announcements**, **Security & Abuse**, **Platform Settings** (full-screen Maintenance Mode + Signup Pause), **Template Live Preview**, and permanent `mail_events` send totals |

## IAM & Security

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/iam-3d-still.svg">
  <img src="docs/iam-3d.svg" width="100%" alt="4-Role ascending IAM hierarchy: User, Manager (per-campaign), Admin, and Owner.">
</picture>

- **Strict User Isolation** — User Portal pages (`members.html`, `dashboard.html`, `composer.html`, `broadcast.html`, `stats.html`) return **only your own** contacts, campaigns, and logs, even for Owners and Admins. Only the Admin Panel requests global views via `?all=true`.
- **Per-Campaign Managers** — Users can add or remove Managers for a specific campaign (or all their campaigns) from **Profile → Campaign Managers**. A person can be a regular `User` on their own workspace and a `Manager` on someone else's campaign without Admin Panel access.
- **Owner-Only Global Roles** — Both `Owner` and `Admin` can open the Admin Panel, but **only `Owner`** (`ADMIN_EMAILS`) can grant or revoke global `Admin` access.
- **Security Hardening** — AES-256-GCM credential encryption, HMAC-signed unsubscribe & click-tracking URLs, RFC 8058 one-click `List-Unsubscribe` headers, CSP, rate limiting, and Supabase bearer authentication on every workspace API.

## Quick Start

### Requirements

- Node.js **22.16+** and npm
- A [Supabase](https://supabase.com) project for Auth & database

### Local Setup

```sh
git clone https://github.com/Harshvats4140/mailplot.git
cd mailplot
npm ci
cp .env.example .env
```

1. Run [database/supabase_schema.sql](database/supabase_schema.sql) in your Supabase SQL Editor (creates `public.campaigns`, `public.app_kv`, and policies).
2. Add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to `.env`. Keep the service role key server-side only.
3. On a first setup, generate separate values for `ENCRYPTION_KEY` and `PREFERENCE_SECRET` with Node:

   ```sh
   node -e "const c=require('node:crypto'); console.log('ENCRYPTION_KEY='+c.randomBytes(32).toString('hex')); console.log('PREFERENCE_SECRET='+c.randomBytes(32).toString('hex'))"
   ```

   Copy both output lines into `.env`, then set `ADMIN_EMAILS` to your verified Owner email(s). Keep these values private. For an existing setup, keep the original `ENCRYPTION_KEY`; changing it can make saved mail credentials unreadable.
4. Start the server:

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000), connect a sender in **Settings → Email Connection**, and send yourself a test email.

## Features

| Area | Highlights |
| --- | --- |
| **Composer Pro** | 1-click color theme presets (works for both templates and custom/Block Builder HTML), inline signature customizer, drag-and-drop Block Builder, live mobile/desktop preview, cursor-aware merge tags, and 1-click test sends. |
| **Members** | CSV/Excel auto-cleaning import, groups, soft user-side removal (keeps Admin records intact), duplicate handling, consent & unsubscribe tracking. |
| **1-Click Senders** | Send over **HTTPS port 443** with **Gmail**, **Outlook / Microsoft 365**, and **Zoho Mail** OAuth — plus Brevo, Resend, SendGrid, Mailercloud, and SMTP support. |
| **Broadcast & Automations** | Scheduled campaigns, A/B splits, welcome & birthday drip sequences, pause/resume, and Web Audio completion chimes. |
| **Analytics & Tracking** | Per-campaign performance table (`Sent`, `Unique Opens`, `Open Rate`, `Clicks`, `CTR`, `Failed`), link heatmap, and CSV exports. |
| **Signup Forms & Segments** | Branded hosted/embeddable signup forms with manual approval queue and engagement-based segments. |
| **Templates & Support** | Reusable personal template library, built-in responsive starters, in-app Support Center, and installable PWA. |

## Connect Email Providers (OAuth)

Register the exact backend callback URL for each provider:

| Provider | Callback URL | Environment Variables |
| --- | --- | --- |
| **Gmail** | `/api/gmail/callback` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Outlook / M365** | `/api/outlook/callback` | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID=common` |
| **Zoho Mail** | `/api/zoho/callback` | `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REGION=in` |

<details>
<summary><strong>Configure Gmail OAuth</strong></summary>

1. Create an OAuth 2.0 Web Client in Google Cloud Console and enable the **Gmail API**.
2. Add your callback URL (`https://your-backend.onrender.com/api/gmail/callback`).
3. Under **Google Auth Platform → Audience**, add test users or click **Publish app** so any Gmail user can connect.
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server environment.

</details>

<details>
<summary><strong>Configure Outlook / Microsoft 365 OAuth</strong></summary>

1. In [Microsoft Entra admin center](https://entra.microsoft.com), open **App registrations → New registration** and select **All Microsoft account users** (Multitenant + personal).
2. Add a **Web** redirect URI: `https://your-backend.onrender.com/api/outlook/callback`.
3. Under **API permissions → Microsoft Graph (Delegated)**, add `offline_access`, `User.Read`, and `Mail.Send`.
4. Create a client secret and save its **Value** (not Secret ID) as `MICROSOFT_CLIENT_SECRET`, plus the **Application (client) ID** as `MICROSOFT_CLIENT_ID`, and `MICROSOFT_TENANT_ID=common`.

</details>

<details>
<summary><strong>Configure Zoho Mail OAuth</strong></summary>

1. Create a **Server-based Application** in Zoho API Console (`api-console.zoho.in` for India, or your matching region).
2. Set the authorized redirect URI to `https://your-backend.onrender.com/api/zoho/callback`.
3. Set `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, and `ZOHO_REGION` on the server.

</details>

## Deployment

- **Frontend (`public/`):** Deploy to Vercel using [vercel.json](vercel.json) (proxies `/api/*`, `/send`, `/stats`, `/track/*` to your backend).
- **Backend (Express):** Deploy to Render using [render.yaml](render.yaml) (uses `app_kv` in Supabase to persist settings, IAM roles, per-campaign managers, templates, schedules, and support tickets across restarts).
- **Docker:**

```sh
docker build -t mailpilot-studio .
docker run -d --name mailpilot --restart unless-stopped \
  -p 3000:3000 -v mailpilot-data:/var/data --env-file .env mailpilot-studio
```

## Development & Artwork

```sh
npm run check          # Syntax check all JS files
npm test               # Run Node test suite
node scripts/readme-art.js   # Regenerate all 6 full-3D SVG scenes + stills
```

## Project Layout

- `public/` — responsive pages, Composer Pro, Block Builder, Admin Panel, PWA assets
- `server/routes/` — isolated APIs for members, campaigns, IAM, managers, OAuth, schedules, tracking, support
- `server/lib/` — Gmail, Outlook, Zoho, SMTP/API dispatch, AES-256-GCM crypto, automation engine
- `database/supabase_schema.sql` — Supabase tables (`campaigns`, `app_kv`) & RLS policies
- `docs/` — 6 self-contained animated 3D SVGs and `prefers-reduced-motion` stills
- `tests/` — server and Studio workflow tests

## Support the Project

If MailPilot Studio saves you time, feel free to send a coffee via UPI:

**UPI ID:** `harshvats4140@oksbi` · [☕ Pay via UPI](upi://pay?pa=harshvats4140@oksbi&pn=Harsh%20Vats&cu=INR&tn=Coffee%20for%20MailPilot%20Studio)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/footer-still.svg">
  <img src="docs/footer.svg" width="100%" alt="MailPilot Studio — Powered by Ascent Circle">
</picture>
