<div align="center">

<img src="docs/hero.svg" alt="MailPilot Studio — Premium HTML email campaign platform" width="100%" />

<br />

<p>
  <a href="https://www.mailpilot.cv"><img src="https://img.shields.io/badge/Live%20App-www.mailpilot.cv-ffd641?style=for-the-badge&labelColor=181b19" alt="Live App" /></a>
  <a href="https://mailpilot-studio.onrender.com/api/health"><img src="https://img.shields.io/badge/API-Render%20Live-55d7a2?style=for-the-badge&labelColor=181b19" alt="API Health" /></a>
  <img src="https://img.shields.io/badge/Gmail%20API-1--Click%20OAuth-EA4335?style=for-the-badge&logo=gmail&logoColor=white" alt="Gmail API 1-Click OAuth" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D%2022.5-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 22.5+" />
  <img src="https://img.shields.io/badge/Auth-Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase Auth" />
  <img src="https://img.shields.io/badge/Security-AES--256--GCM-ffd641?style=for-the-badge&labelColor=181b19" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/Tests-15%2F15%20Passing-55d7a2?style=for-the-badge&labelColor=181b19" alt="Tests Passing" />
</p>

<h3>
  <a href="https://www.mailpilot.cv">Live App</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-features">Features</a> •
  <a href="#-1-click-gmail-setup-free">Gmail OAuth</a> •
  <a href="#-deploy">Deploy</a> •
  <a href="#-api-reference">API</a>
</h3>

<p>
  <strong>A modern, self-hosted HTML email campaign platform — 1-click Gmail sending over HTTPS, built-in HTML Email Agent, smart setup wizard, AES-256-GCM encryption, and one-click RFC 8058 unsubscribe.</strong>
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
| 📧 **1-Click Connect Gmail** | Sign in with **Google OAuth 2.0** and send directly via **Gmail API (`users.messages.send`)** over **HTTPS port `443`** — **$0 free**, no App Password needed, works even on Render Free where SMTP ports `587`/`465` are blocked. |
| 🔌 **Optional HTTPS API & SMTP** | Collapsed under **Advanced: Manual SMTP / API Key** in Settings — auto-detects **Brevo** (`xkeysib-…`), **Resend** (`re_…`), **SendGrid** (`SG.…`), and **Mailercloud** (`uFUEB-…`) over port `443`, plus standard pooled Nodemailer SMTP for Zoho, Outlook, AWS SES, and custom hosts. |
| 🧭 **4-Step Guided Setup Wizard** | Progressive onboarding card on Dashboard + slim step bars across Settings, Members, Composer, and Broadcast. Completing one step **automatically opens the next** (*Connect email → Add members → Create email → Send broadcast*). |
| 🎨 **Composer & Sample HTML** | Live Desktop/Mobile preview, inline-CSS HTML editor, merge tags (`{{Name}}`, `{{Email}}`, `{{College}}`, `{{Phone}}`, `{{Group}}`, `{{unsubscribe_url}}`), and downloadable [`sample-email.html`](public/sample-email.html). |
| 🤖 **Free Built-in HTML Agent** | Generates and refines responsive, table-based HTML emails (dark, black, and light themes; events, newsletters, welcomes, greetings) **with zero API key or billing** — optionally upgrades to **Gemini** or **OpenAI** via Admin Panel or `.env`. |
| ✍️ **Organization Signature Builder** | 3 email-safe layouts (*Accent Bar*, *Classic Horizontal*, *Stacked Minimal*), custom accent color, auto-resized logo upload (up to **10 MB**), social links, live preview, and automatic embedding in Composer & Broadcast. |
| 👥 **Members, Import & Bulk Delete** | Isolated per-owner lists + legacy Supabase directory, owner display names from Auth, subscription filters, sorting, RFC-4180 CSV & **Excel (`.xlsx`/`.xls`)** import with **Sample CSV/Excel** downloads, and fast chunked **Delete Selected** / **Delete All Filtered** / **Trash & Restore**. |
| 🏷️ **Smart Campaigns & Attribution** | Campaigns auto-name from the email's subject/title (no more generic `"Default Campaign"`), persist in Supabase or SQLite, and show the creator's **Google name & email** in Admin Campaign History. |
| 📊 **Tracking & Compliance** | 1×1 open tracking pixels (`/track/open`), HMAC-signed unsubscribe links, RFC 8058 **`List-Unsubscribe: One-Click`** headers, and proxy-aware public URLs (`TRACKING_BASE_URL` / Render / Railway). |
| 🛡️ **Hardened Security** | Live Supabase JWT verification, **Admins & Roles** management, verified-email admin checks, **AES-256-GCM** encrypted secrets & OAuth tokens, signed HMAC OAuth state, strict CORS, Helmet CSP, SSRF-protected SMTP allowlist, and **clean user-facing errors** (technical diagnostics shown only to admins & logs). |
| 💎 **Plans & Monthly Quotas** | Monthly UTC sending quotas (failed/interrupted sends **never** waste quota), plan upgrade requests, admin approvals, activity logs, and `/api/health` monitoring. |

---

## 🚀 Quick Start

```bash
# 1. Clone & install
git clone https://github.com/Harshvats4140/mailplot.git
cd mailplot
npm install

# 2. Configure environment
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAILS
# Optional for 1-click Gmail: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET

# 3. Verify & start
npm run check && npm test
npm start
```

Open **`http://localhost:3000`** → sign in → follow the **4-Step Quick Setup** card on your Dashboard (or visit [`/guide.html`](public/guide.html))!

---

## 📧 1-Click Gmail Setup (Free)

Send directly from any Gmail or Google Workspace account over **HTTPS port `443`** — **$0 billing required**:

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create/select a project.
2. **APIs & Services → Library** → enable **`Gmail API`**.
3. **Google Auth Platform → Data Access** → add scopes:
   - `https://www.googleapis.com/auth/gmail.send`
   - `https://www.googleapis.com/auth/userinfo.email`
4. **Google Auth Platform → Audience** → choose **External** and add test users while in Testing mode.
5. **Google Auth Platform → Clients → Create client → Web application**:
   - Add Authorized redirect URIs:
     - `https://mailpilot-studio.onrender.com/api/gmail/callback`
     - `http://localhost:3000/api/gmail/callback`
6. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Render Environment Variables (or local `.env`).
7. Users simply open **Settings → Email Connection** and click **Connect Gmail**.

> **Quota note:** Google's Gmail API is free; each connected account respects Google's own daily sending limit (**~500/day** personal Gmail, **~2,000/day** Google Workspace).

---

## ☁️ Deploy

MailPilot Studio runs **live and 100% free** using a split Vercel + Render + Supabase architecture:

| Layer | Service | Live URL |
| --- | --- | --- |
| **Frontend (CDN + Proxy)** | Vercel | [https://www.mailpilot.cv](https://www.mailpilot.cv) ([alias](https://mailplot-navy.vercel.app)) |
| **Backend API** | Render Free | [https://mailpilot-studio.onrender.com](https://mailpilot-studio.onrender.com) ([health](https://mailpilot-studio.onrender.com/api/health)) |
| **Auth & Database** | Supabase Free | PostgreSQL + Google OAuth |
| **Email Transport** | Gmail API (HTTPS `443`) | $0 — no blocked SMTP ports |

### Option A — Vercel Frontend + Render Free Backend (Current Production)
1. Deploy the backend on [render.com](https://render.com) via **New + → Blueprint** pointing to `Harshvats4140/mailplot`. [`render.yaml`](render.yaml) configures `plan: free`, `/api/health`, `CAMPAIGN_STORAGE=supabase`, and auto-generated `ENCRYPTION_KEY` & `PREFERENCE_SECRET`.
2. Add secrets in Render Environment: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`.
3. Import the same repo on Vercel with preset **Other** (root `./`). [`vercel.json`](vercel.json) serves `public/` with hardened security headers and proxies `/api/*`, `/send`, `/stats`, `/clear-stats`, and `/track/open` to Render.
4. Configure **Supabase → Authentication → URL Configuration** with `Site URL = https://www.mailpilot.cv` and Redirect URLs for `/login.html` and `/dashboard.html`.

> **Free-tier persistence note:** Render Free's `/tmp/mailpilot.sqlite` resets on sleep/redeploy (clearing SQLite settings, OAuth tokens, and dynamic admins), while Supabase-backed `campaigns` and legacy `users` remain permanent. Upgrade to Render Starter (with persistent disk) or self-host via Docker for permanent SQLite storage and open SMTP ports `587`/`465`.

### Option B — Docker / VPS (Persistent Storage + Open SMTP Ports)
```bash
docker build -t mailpilot-studio .
docker run -d --name mailpilot --restart unless-stopped \
  -p 3000:3000 \
  -v mailpilot-data:/var/data \
  --env-file .env \
  mailpilot-studio
```

---

<details>
<summary><b>🗂️ Project Structure</b> (click to expand)</summary>

```text
.
├── database/
│   └── supabase_schema.sql      # Idempotent PostgreSQL schema & hardened RLS policies
├── docs/
│   ├── hero.svg                 # Animated README hero banner
│   ├── workflow.svg             # Animated 5-step pipeline diagram
│   └── footer.svg               # Animated footer wave
├── public/
│   ├── assets/                  # Self-hosted icons, fonts, Chart.js, SheetJS, Supabase SDK & licenses
│   ├── css/                     # Modular styles (foundation, workspace, auth, dashboard, plans, guide, ai-agent, setup-wizard)
│   ├── js/                      # Page controllers (common, setup-wizard, signature, ai-agent, guide, broadcast, members, index, admin, setting, template, profile, plans, stats, auth)
│   ├── sample-email.html        # Ready-to-customize responsive HTML email template
│   ├── guide.html               # 4-step interactive onboarding & reference guide
│   └── *.html                   # App views (login, register, dashboard, composer, members, broadcast, template, stats, plans, profile, setting, admin, unsubscribe)
├── scripts/
│   └── check.js                 # Syntax check across all 34 JS files (`npm run check`)
├── server/
│   ├── lib/                     # config.js, crypto.js (AES-256-GCM), gmailApi.js (OAuth/MIME), smtp.js (SMTP + HTTPS APIs), localHtmlAgent.js
│   ├── middleware/              # auth.js (Supabase JWT, admin store, Auth owner directory cache)
│   ├── routes/                  # admins, ai, campaigns, gmail, logs, members, preferences, send, settings
│   ├── server.js                # Express entry point, CSP, CORS, trust proxy, graceful shutdown
│   └── store.js                 # SQLite store (plans, quotas, contacts, campaigns, settings, mail events)
├── tests/
│   └── server.test.js           # Built-in node:test suite (`npm test` — 15/15 passing)
├── Dockerfile & .dockerignore
├── render.yaml
├── vercel.json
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
| `GOOGLE_CLIENT_ID` | Recommended | Google OAuth Web Client ID for 1-click **Connect Gmail** |
| `GOOGLE_CLIENT_SECRET` | Recommended | Google OAuth Client Secret (keep private!) |
| `GOOGLE_REDIRECT_URI` | No | Optional override (defaults to `<TRACKING_BASE_URL>/api/gmail/callback`) |
| `TRACKING_BASE_URL` | Recommended | Live HTTPS base URL for unsubscribe & open-tracking links |
| `MAILPILOT_DB` | Recommended | Persistent SQLite path (e.g. `/var/data/mailpilot.sqlite`) |
| `ENCRYPTION_KEY` | Recommended | Dedicated secret for AES-256-GCM credential & OAuth token encryption |
| `PREFERENCE_SECRET` | Recommended | Dedicated HMAC secret for signed unsubscribe & OAuth state tokens |
| `ALLOWED_ORIGINS` | No | Extra allowed frontend CORS origins (same-origin is always allowed) |
| `SMTP_ALLOWED_HOSTS` | No | Override default allowlist (Gmail, Outlook, Zoho, Brevo, Resend, SendGrid, Mailgun, Mailercloud, SES `us-east-1`) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | No | Optional server-side LLM key (uses free built-in HTML Agent if unset) |
| `AI_MODEL` / `AI_BASE_URL` | No | Optional model & OpenAI-compatible endpoint |
| `CAMPAIGN_STORAGE` | No | `sqlite` (default) or `supabase` |
| `PORT` / `NODE_ENV` | No | Defaults: `3000` / `production` |

</details>

<details>
<summary><b>📡 API Reference</b> (click to expand)</summary>

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Public | Server & SQLite health check |
| `/api/config` | `GET` | Public | Returns public `supabaseUrl` & `supabaseAnonKey` |
| `/api/gmail/status` | `GET` | Bearer | Check if Gmail OAuth is configured & connected |
| `/api/gmail/connect` | `GET` | Bearer | Return signed Google OAuth authorization URL |
| `/api/gmail/callback` | `GET` | Signed state | Exchange OAuth code & store encrypted tokens |
| `/api/gmail/disconnect` | `POST` | Bearer | Revoke & remove stored Gmail OAuth tokens |
| `/api/members` | `GET` / `POST` | Bearer | List or save contacts (15 MB limit for bulk imports) |
| `/api/members/bulk-delete` | `POST` | Bearer | Fast chunked soft-delete (or admin permanent delete) |
| `/api/members/:id` | `DELETE` | Bearer | Soft-delete or hard-delete (admin) a contact |
| `/api/campaigns` | `GET` / `POST` | Bearer | List (with creator name/email) or upsert with smart naming |
| `/api/campaigns/:id` | `DELETE` | Bearer | Delete an owned campaign |
| `/api/settings` | `GET` / `POST` | Bearer | Read/save encrypted per-account settings |
| `/api/settings/test` | `POST` | Bearer | Verify Gmail OAuth, HTTPS API key, or SMTP |
| `/api/ai/status` | `GET` | Bearer | Active HTML Agent mode (`local` or `api`) |
| `/api/ai/generate-html` | `POST` | Bearer | Generate or refine responsive HTML emails |
| `/api/admin/ai` | `GET` / `POST` | Admin | Manage shared server-side LLM key |
| `/api/admins` | `GET` / `POST` / `DELETE` | Admin | Manage dynamic server administrators |
| `/api/subscription` | `GET` | Bearer | Plan, quota & monthly usage |
| `/api/subscription/request` | `POST` | Bearer | Request or cancel plan change |
| `/api/admin/plans` | `GET` / `POST` | Admin | View all accounts or manage plans |
| `/api/admin/subscriptions` | `POST` | Admin | Approve, decline, or assign user plans |
| `/api/logs` | `GET` / `POST` | Bearer | Read/write Supabase audit logs |
| `/send` | `POST` | Bearer | Send via Gmail API, HTTPS API, or SMTP with tracking & RFC 8058 headers |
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
| `npm run check` | Syntax check all 34 JS files |
| `npm test` | Run built-in `node:test` unit suite (`15/15`) |

- **SMTP timeout on Render Free:** Render Free blocks outbound ports `25`, `465`, and `587`. Use **Connect Gmail** (or Brevo/Resend/SendGrid/Mailercloud API key) which sends over HTTPS port `443`.
- **Gmail `has not been used` error:** Enable **`Gmail API`** in Google Cloud Console → APIs & Services → Library.
- **Admin Panel hidden:** Add your verified Supabase email to `ADMIN_EMAILS` (or via **Admin Panel → Admins & Roles**).
- **Port `3000` busy on Windows:** `Stop-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess -Force`
- **SQLite unavailable:** Ensure Node.js `>= 22.5.0` (`node -v`).

</details>

---

<div align="center">
  <sub>Built with 💛 by <a href="https://ascentcircle.in"><strong>Ascent Circle</strong></a> · If MailPilot Studio helps you, give it a ⭐!</sub>
</div>

<img src="docs/footer.svg" alt="Animated MailPilot footer wave" width="100%" />
