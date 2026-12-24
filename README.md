<div align="center">

<img src="docs/hero.svg" alt="MailPilot Studio — Self-hosted HTML email campaign platform" width="100%" />

<br />

<p>
  <a href="https://www.mailpilot.cv"><img src="https://img.shields.io/badge/Live%20App-www.mailpilot.cv-ffd641?style=for-the-badge&labelColor=181b19" alt="Live App" /></a>
  <a href="https://mailpilot-studio.onrender.com/api/health"><img src="https://img.shields.io/badge/API-Render%20Live-55d7a2?style=for-the-badge&labelColor=181b19" alt="API Health" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 22.5+" />
  <img src="https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Auth-Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase Auth" />
  <img src="https://img.shields.io/badge/Security-AES--256--GCM-ffd641?style=for-the-badge&labelColor=181b19" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/Tests-9%2F9%20Passing-55d7a2?style=for-the-badge&labelColor=181b19" alt="Tests Passing" />
</p>

<h3>
  <a href="https://www.mailpilot.cv">Live App</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-features">Features</a> •
  <a href="#-how-it-works">How It Works</a> •
  <a href="#-deploy">Deploy</a> •
  <a href="#-api-reference">API</a>
</h3>

<p>
  <strong>Send personalized, branded HTML email campaigns from your own server — zero SaaS lock-in, encrypted credentials, built-in HTML Agent, and one-click unsubscribe.</strong>
</p>

</div>

---

## ⚡ How It Works

<div align="center">
  <img src="docs/workflow.svg" alt="MailPilot Studio animated 5-step email pipeline" width="100%" />
</div>

---

## ✨ Features

| Module | What You Get |
| --- | --- |
| 🎨 **Composer & Sample HTML** | Live Desktop/Mobile preview, inline-CSS HTML editor, merge tags (`{{Name}}`, `{{Email}}`, `{{College}}`, `{{Phone}}`, `{{Group}}`, `{{unsubscribe_url}}`), and downloadable [`sample-email.html`](public/sample-email.html). |
| 🤖 **Free Built-in HTML Agent** | Generates and refines responsive, table-based HTML emails (dark/black/light themes, events, newsletters, welcomes, greetings) **with zero API key or billing** — optionally upgrades seamlessly to **Gemini** or **OpenAI** via Admin Panel or `.env`. |
| ✍️ **Organization Signature Builder** | 3 email-safe layouts (*Accent Bar*, *Classic Horizontal*, *Stacked Minimal*), custom accent color, auto-resized logo upload (up to **10 MB**), socials, live preview, and automatic embedding in Composer & Broadcast. |
| 👥 **Members & Sheet Import** | Isolated per-owner directories in SQLite + legacy Supabase support, groups, soft-delete/restore, RFC-4180 CSV & **Excel (`.xlsx`/`.xls`)** import, and one-click **Sample CSV / Sample Excel** downloads. |
| 🚀 **Save-Once Broadcast Engine** | Enter SMTP & pacing details **once** — encrypted server-side and auto-collapsed on future visits. Supports pooled Nodemailer SMTP, Mailercloud REST fallback, batch delays, run limits, and pause/resume. |
| 📊 **Tracking & Compliance** | 1×1 open tracking pixels (`/track/open`), HMAC-signed unsubscribe links, RFC 8058 **`List-Unsubscribe: One-Click`** headers, and proxy-aware public URLs (`TRACKING_BASE_URL` / Render / Railway). |
| 🧭 **Auto-Advancing Onboarding Guide** | Built-in [`/guide.html`](public/guide.html) with an interactive accordion checklist (auto-opens the next step when you complete one!), copyable **Gmail / Outlook / Zoho / Relay** App Password walkthroughs, and troubleshooting FAQ. |
| 🛡️ **Hardened Security** | Live Supabase JWT verification, verified-email admin checks (`ADMIN_EMAILS` / `app_metadata.role`), **AES-256-GCM** encrypted secrets, strict same-origin CORS, Helmet CSP, SSRF-protected SMTP allowlist, and rate limiters. |
| 💎 **Plans, Quotas & Admin Panel** | Monthly UTC sending quotas (interrupted/failed sends **never** waste quota), plan upgrade requests, admin approvals, shared AI key management, activity logs, and `/api/health` monitoring. |

---

## 🚀 Quick Start

```bash
# 1. Clone & install
git clone https://github.com/Harshvats4140/mailplot.git
cd mailplot
npm install

# 2. Configure environment
cp .env.example .env   # Fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAILS

# 3. Verify & start
npm run check && npm test
npm start
```

Open **`http://localhost:3000`** → sign in → check **`/guide.html`** for the interactive step-by-step setup & App Password guide!

---

## ☁️ Deploy

MailPilot Studio ships **ready for production** with [`render.yaml`](render.yaml), [`Dockerfile`](Dockerfile), and `trust proxy` enabled.

### Option A — Render (Free Tier — $0/month)
1. Go to [render.com](https://render.com) → **New + → Blueprint** → connect `Harshvats4140/mailplot`.
2. [`render.yaml`](render.yaml) uses **`plan: free`** with `/api/health`, `CAMPAIGN_STORAGE=supabase`, `TRACKING_BASE_URL=https://mailpilot-studio.onrender.com`, `ALLOWED_ORIGINS=https://www.mailpilot.cv,https://mailpilot.cv,https://mailplot-navy.vercel.app`, `ADMIN_EMAILS=ascentcircle.official@gmail.com`, and auto-generated `ENCRYPTION_KEY` & `PREFERENCE_SECRET`.
3. Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
4. Add `https://www.mailpilot.cv` in **Supabase → Authentication → URL Configuration** (`Site URL` + Redirect URLs for `/login.html` and `/dashboard.html`).

> **Free-tier note:** Render's free filesystem (`/tmp/mailpilot.sqlite`) resets on redeploy/sleep, so saved SQLite settings/SMTP passwords/plans/quotas reset until you re-enter them. For **100% free permanent disk persistence**, deploy the same [`Dockerfile`](Dockerfile) on an **Oracle Cloud Always Free** VPS (with `-v mailpilot-data:/var/data`).

### Option B — Live Production Architecture (Vercel Frontend + Render Backend)
- **Live Frontend (Vercel):** [https://www.mailpilot.cv](https://www.mailpilot.cv) (alias: [mailplot-navy.vercel.app](https://mailplot-navy.vercel.app))
- **Live Backend API (Render):** [https://mailpilot-studio.onrender.com](https://mailpilot-studio.onrender.com) ([health check](https://mailpilot-studio.onrender.com/api/health))
- **Proxy:** [`vercel.json`](vercel.json) serves `public/` from Vercel's CDN and proxies `/api/*`, `/send`, `/stats`, `/clear-stats`, and `/track/open` directly to Render.

### Option C — Docker / Railway / VPS
```bash
docker build -t mailpilot-studio .
docker run -d --name mailpilot --restart unless-stopped \
  -p 3000:3000 \
  -v mailpilot-data:/var/data \
  --env-file .env \
  mailpilot-studio
```

> **Live check:** [https://www.mailpilot.cv/api/health](https://www.mailpilot.cv/api/health) and [https://mailpilot-studio.onrender.com/api/health](https://mailpilot-studio.onrender.com/api/health) return `{"status":"ok","db":"ok"}`. Unsubscribe links in sent emails point straight to `https://mailpilot-studio.onrender.com/unsubscribe.html?...`.

---

<details>
<summary><b>🗂️ Project Structure</b> (click to expand)</summary>

```text
.
├── database/
│   └── supabase_schema.sql      # Idempotent PostgreSQL schema & RLS policies
├── docs/
│   ├── hero.svg                 # Animated README hero banner
│   ├── workflow.svg             # Animated 5-step pipeline diagram
│   └── footer.svg               # Animated footer wave
├── public/
│   ├── assets/                  # Self-hosted icons, fonts, Chart.js, SheetJS, Supabase SDK
│   ├── css/                     # Modular styles (foundation, workspace, auth, dashboard, plans, guide, ai-agent)
│   ├── js/                      # Page controllers (common, signature, ai-agent, guide, broadcast, members, index, admin, setting, template, profile, plans, stats, auth)
│   ├── sample-email.html        # Ready-to-customize responsive HTML email template
│   ├── guide.html               # Auto-advancing onboarding & App Password guide
│   └── *.html                   # App views (login, register, dashboard, composer, members, broadcast, template, stats, plans, profile, setting, admin, unsubscribe)
├── scripts/
│   └── check.js                 # Syntax check across all JS files (`npm run check`)
├── server/
│   ├── lib/                     # config.js, crypto.js (AES-256-GCM), smtp.js (pooled relay), localHtmlAgent.js
│   ├── middleware/              # auth.js (Supabase JWT & admin guard)
│   ├── routes/                  # ai, campaigns, logs, members, preferences, send, settings
│   ├── server.js                # Express entry point, CSP, CORS, trust proxy, graceful shutdown
│   └── store.js                 # SQLite store (plans, quotas, contacts, campaigns, settings, mail events)
├── tests/
│   └── server.test.js           # Built-in node:test suite (`npm test`)
├── Dockerfile & .dockerignore
├── render.yaml
└── .env.example
```

</details>

<details>
<summary><b>⚙️ Environment Variables</b> (click to expand)</summary>

| Variable | Required | Description |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Your Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side secret key (keep private!) |
| `ADMIN_EMAILS` | Yes | Comma-separated verified emails allowed into Admin Panel |
| `TRACKING_BASE_URL` | Recommended | Live HTTPS base URL for unsubscribe & open-tracking links |
| `MAILPILOT_DB` | Recommended | Persistent SQLite path (e.g. `/var/data/mailpilot.sqlite`) |
| `ENCRYPTION_KEY` | Recommended | Dedicated secret for AES-256-GCM SMTP/AI encryption |
| `PREFERENCE_SECRET` | Recommended | Dedicated HMAC secret for signed unsubscribe tokens |
| `ALLOWED_ORIGINS` | No | Extra CORS origins (same-origin is always allowed) |
| `SMTP_ALLOWED_HOSTS` | No | Override default provider allowlist (Gmail, Outlook, Zoho, SendGrid, Mailgun, Mailercloud, SES `us-east-1`) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | No | Optional server-side LLM key (uses free built-in HTML Agent if unset) |
| `AI_MODEL` / `AI_BASE_URL` | No | Optional model & OpenAI-compatible endpoint |
| `CAMPAIGN_STORAGE` | No | `sqlite` (default) or `supabase` |
| `PORT` / `NODE_ENV` | No | Defaults: `3000` / `production` |

</details>

<details>
<summary><b>📡 API Reference</b> (click to expand)</summary>

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Server & SQLite status check |
| `/api/config` | `GET` | Public | Returns public `supabaseUrl` & `supabaseAnonKey` |
| `/api/members` | `GET` / `POST` | Bearer | List or save contacts (15 MB limit for bulk imports) |
| `/api/members/:id` | `DELETE` | Bearer | Soft-delete or hard-delete (admin) a contact |
| `/api/campaigns` | `GET` / `POST` | Bearer | List or upsert campaigns (`?all=true` for admins) |
| `/api/campaigns/:id` | `DELETE` | Bearer | Delete an owned campaign |
| `/api/settings` | `GET` / `POST` | Bearer | Read/save encrypted per-account settings |
| `/api/settings/test` | `POST` | Bearer | Verify SMTP connectivity |
| `/api/ai/status` | `GET` | Bearer | Active HTML Agent mode (`local` or `api`) |
| `/api/ai/generate-html` | `POST` | Bearer | Generate or refine responsive HTML emails |
| `/api/admin/ai` | `GET` / `POST` | Admin | Manage shared server-side LLM key |
| `/api/subscription` | `GET` | Bearer | Plan, quota & monthly usage |
| `/api/subscription/request` | `POST` | Bearer | Request or cancel plan change |
| `/api/admin/plans` | `GET` / `POST` | Admin | View all accounts or manage plans |
| `/api/admin/subscriptions` | `POST` | Admin | Approve, decline, or assign user plans |
| `/api/logs` | `GET` / `POST` | Bearer | Read/write Supabase audit logs |
| `/send` | `POST` | Bearer | Send email with pixel, signed unsub & RFC 8058 headers |
| `/stats` / `/clear-stats` | `GET` / `POST` | Bearer | Fetch or hide send/open metrics |
| `/track/open` | `GET` | Public | Returns 1×1 transparent GIF & records open |
| `/api/unsubscribe` / `/api/resubscribe` | `POST` | Signed token | Update recipient preference |
| `/unsubscribe.html` | `POST` | Signed token | RFC 8058 one-click unsubscribe |

</details>

<details>
<summary><b>🛠️ Scripts & Troubleshooting</b> (click to expand)</summary>

| Command | Description |
| --- | --- |
| `npm start` | Start Express + SQLite server |
| `npm run check` | Syntax check all 30 JS files |
| `npm test` | Run built-in `node:test` unit suite (`9/9`) |

- **SMTP `535` error:** Enable 2-Step Verification and generate an **App Password** (see `/guide.html#app-password`).
- **Admin Panel hidden:** Add your verified Supabase email to `ADMIN_EMAILS` and restart.
- **Port `3000` busy on Windows:** `Stop-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess -Force`
- **SQLite unavailable:** Ensure Node.js `>= 22.5.0` (`node -v`).

</details>

---

<div align="center">
  <sub>Built with 💛 by <a href="https://ascentcircle.in"><strong>Ascent Circle</strong></a> · If MailPilot Studio helps you, give it a ⭐!</sub>
</div>

<img src="docs/footer.svg" alt="Animated MailPilot footer wave" width="100%" />
