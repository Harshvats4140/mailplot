<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero-still.svg">
  <img src="docs/hero.svg" width="100%" alt="MailPilot Studio. Give your emails wings.">
</picture>

<div align="center">

**[Open MailPilot](https://www.mailpilot.cv) · [Quick start](#quick-start) · [Campaign tools](#campaign-tools) · [Deployment](#deployment) · [API reference](#api-reference)**

![Node.js](https://img.shields.io/badge/Node.js-22.5%2B-2453dd?style=flat-square)
![Express](https://img.shields.io/badge/Express-4-152a51?style=flat-square)
![Supabase](https://img.shields.io/badge/Auth-Supabase-148155?style=flat-square)
![SQLite](https://img.shields.io/badge/Storage-SQLite-1568ad?style=flat-square)
![PWA](https://img.shields.io/badge/Web-installable-7849cd?style=flat-square)

</div>

# MailPilot Studio

Build a newsletter, welcome new subscribers and compare campaigns in a self-hosted email workspace. Design visually or use your own HTML. Send through an account you already manage.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/workflow-still.svg">
  <img src="docs/workflow.svg" width="100%" alt="Connect a sender, grow your list, design an email, schedule delivery and compare results.">
</picture>

## Quick start

Use Node.js 22.5 or later, npm and a Supabase project. From a local checkout, install the dependencies and create a **new** environment file if you do not already have one.

```sh
git clone https://github.com/Harshvats4140/mailplot.git
cd mailplot
npm ci
cp .env.example .env
```

1. Apply [the database schema](database/supabase_schema.sql) in your Supabase project. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`. Keep the service role key on the server.
2. Set stable, independent `ENCRYPTION_KEY` and `PREFERENCE_SECRET` values. Set `ADMIN_EMAILS` to the verified addresses that manage this installation.
3. Add your local login and dashboard URLs to the Supabase redirect list. Set `NODE_ENV=development` for local development.

```sh
npm run check
npm test
npm start
```

Open [localhost:3000](http://localhost:3000). Connect a sender in **Settings → Email Connection** and add your own address in **Members**. Try the [sample HTML email](public/sample-email.html) and send yourself a test before selecting a real list.

## Campaign tools

| Where to start | What you can do |
| --- | --- |
| **Composer** | Drag headings, text, images, buttons, columns and dividers into place. Move blocks with the arrow controls on touch screens. Preview an individual recipient, mobile layout or simulated dark mode. |
| **Composer → More actions** | Generate subject ideas and preheader text, restore a draft as HTML, send a test, save a private template or publish a design to the shared library. |
| **Members → Add member** | Import CSV or Excel, check duplicates, organize contacts into groups, record birthdays and manage subscriptions. |
| **Signup forms** | Choose a title, logo, color and destination group. Share the hosted page or embed its iframe. Review each request before it enters the directory. |
| **Segments** | Combine group and organization with recent opens, clicks, inactivity or failures. Applying a segment copies the current matches to Broadcast. |
| **Broadcast** | Check merge fields, recipient eligibility, URL syntax and available quota. Preview the message and test links before sending. A valid URL can still lead to a missing page. |
| **Calendar** | Review scheduled sends by local date, reschedule pending jobs or cancel them. Schedule with a connected Gmail, Outlook or Zoho account. |
| **Automations** | Send welcome messages, birthday reminders and follow-up sequences from published designs. Pause or resume a sequence from Campaign tools. |
| **Reports** | Compare campaigns and A/B variants, inspect the link heatmap and export CSV. Privacy features and automated scans can change open and click counts. |
| **Team designs** | Invite verified accounts as viewers or editors. Invitations arrive in the app. Shared access covers published designs only. |
| **Sidebar** | Press **Ctrl / ⌘ + K** to jump to a page. Open the bell for campaign activity or ask Pilot for help with the current page. |
| **Settings** | Customize your organization signature, logo, brand colors, social links and sending defaults. |
| **Support** | Search in-app help, send a support request and read replies. Administrators can review and resolve requests. |

### Try a welcome sequence

1. Create a welcome email in **Composer**. Personalize it with `{{Name}}`, `{{Email}}`, `{{College}}`, `{{Phone}}` or `{{Group}}`. Keep `{{unsubscribe_url}}` in custom HTML.
2. Choose **More actions → Publish design**. Publish a second design for your follow-up.
3. In **Campaign tools → Automations**, select **A member joins**. Choose a group and add steps for day 0 and day 3. Each delay is measured from the original event.
4. Create a signup form for that group. When you approve a new contact, the next worker run can deliver the first step.

> Sequences copy the designs at activation. Welcome triggers use newly added server-directory contacts. Birthday triggers use the member’s birthday and the UTC date. Paused welcome steps catch up on resume. Signup requests require manual approval and do not verify ownership of an email address.

### Compare two versions

In **Broadcast → Schedule**, enable **A/B test**. Change the second subject or select another published design. MailPilot randomly splits the eligible recipients as evenly as possible. Each address receives one version. Compare the two in **Campaign tools → Reports** and choose your preferred version for future campaigns.

### Working on mobile

Open the HTTPS site in a browser that supports web app installation and use its install or home-screen action. The service worker caches public artwork and the landing page. Campaigns, account access and sending require a connection. The browser keeps up to 12 recent HTML versions per user and campaign, subject to local storage space. Clearing site data removes those versions.

## Project map

- `public/` holds the responsive app pages, local artwork, email editor and PWA files.
- `server/routes/` contains APIs for contacts, campaigns, delivery, support, signup forms, schedules, automation and reports.
- `server/lib/automation.js` matches welcome and birthday events against each account’s current contacts.
- `server/store.js` stores accounts, contacts, schedules and activity in SQLite. A configured Supabase `app_kv` table mirrors selected workspace records.
- `database/supabase_schema.sql` contains the PostgreSQL schema. `tests/` covers server behavior and the Studio workflows.

## Sender setup

| Connection | Environment | Callback path |
| --- | --- | --- |
| Gmail | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/api/gmail/callback` |
| Outlook | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, optional `MICROSOFT_TENANT_ID` | `/api/outlook/callback` |
| Zoho | `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REGION` | `/api/zoho/callback` |

Register each callback against the exact public origin used by your installation. For immediate sends you can also configure SMTP or the supported Brevo, Resend, SendGrid and Mailercloud API transports. Provider limits and workspace quotas still apply.

<details>
<summary>Configure Gmail OAuth</summary>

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

</details>

## Deployment

Run one always-on Express process with a persistent SQLite volume for scheduled jobs, event history, contacts and signup requests. The scheduler checks every 30 seconds. A sleeping server cannot deliver on time. A job interrupted during delivery should be reviewed before you retry it.

**Installation branding.** Set the public name, logo and accent in [branding.js](public/js/branding.js) to customize navigation, the favicon and page titles. Update [the manifest](public/assets/manifest.webmanifest) and app icons for an installed copy. Branding leaves the operator and legal notices in place.

**Branded domains.** Point your chosen domain at the frontend host and configure HTTPS there. Set `TRACKING_BASE_URL` to the public base URL, set `ALLOWED_ORIGINS` to your frontend origin and update OAuth callbacks and Supabase redirects. The app does not provision DNS or certificates.

### Split frontend and backend

1. Use [render.yaml](render.yaml) as a backend blueprint. Supply environment variables on the host, keep secrets stable across redeploys and attach durable storage at `MAILPILOT_DB`.
2. [vercel.json](vercel.json) publishes `public/` and proxies API, tracking and sending requests. Replace the example backend domain in the rewrites and headers when hosting your own instance.
3. Check `/api/health` and sign in. For embedded forms, allow framing on the public `/api/join/:id` path only.
4. With `CAMPAIGN_STORAGE=supabase`, campaigns use the Supabase campaigns table. The optional `app_kv` mirror covers selected workspace records. Keep the SQLite volume for contacts, pending signups and analytics.

### Docker with persistent storage

```bash
docker build -t mailpilot-studio .
docker run -d --name mailpilot --restart unless-stopped \
  -p 3000:3000 \
  -v mailpilot-data:/var/data \
  --env-file .env \
  mailpilot-studio
```

## Configuration

Pilot can suggest subject lines and answer product questions using built-in rules. With an external model configured in Admin, the submitted text goes to that provider. Keep personal data out of prompts. The HTML agent also supports a local template generator.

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

## API reference

<details>
<summary><b>📡 API Reference</b> (click to expand)</summary>

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/studio` | `GET` / `POST` | Bearer | Designs, invitations, signup review, segments and automation rules |
| `/api/join/:id` | `GET` / `POST` | Public | View a signup form or submit a request |
| `/api/support/tickets` | `GET` / `POST` | Bearer | Read your support requests or open a new request |
| `/api/support/tickets/:id` | `PATCH` | Admin | Update a request, set its status or send a reply |
| `/api/schedules` | `GET` / `POST` | Bearer | List jobs or schedule a campaign with an optional B variant |
| `/api/schedules/:id` | `POST` / `DELETE` | Bearer | Reschedule a pending job or remove a schedule record |
| `/api/ai/pilot` | `POST` | Bearer | Page guidance and subject suggestions |
| `/track/click` | `GET` | Signed link | Log a tracked link and redirect |
| `/api/health` | `GET` | Public | Server & SQLite health check |
| `/api/config` | `GET` | Public | Returns public `supabaseUrl` & `supabaseAnonKey` |
| `/api/gmail/status` | `GET` | Bearer | Check if Gmail OAuth is configured & connected |
| `/api/gmail/connect` | `GET` | Bearer | Return signed Google OAuth authorization URL |
| `/api/gmail/callback` | `GET` | Signed state | Exchange OAuth code & store encrypted tokens |
| `/api/gmail/disconnect` | `POST` | Bearer | Revoke & remove stored Gmail OAuth tokens |
| `/api/outlook/connect` / `/api/zoho/connect` | `GET` | Bearer | Start provider OAuth connection |
| `/api/outlook/callback` / `/api/zoho/callback` | `GET` | Signed state | Save encrypted provider tokens |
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
| `node scripts/readme-art.js` | Regenerate the animated SVGs and their still versions from local brand assets |
| `npm start` | Start Express + SQLite server |
| `npm run check` | Syntax check client, server, scripts and tests |
| `npm test` | Run built-in `node:test` suite with isolated storage and simulated delivery |

- If outbound SMTP is blocked, use **Connect Gmail** (or Brevo/Resend/SendGrid/Mailercloud API key) which sends over HTTPS port `443`.
- **Gmail `has not been used` error:** Enable **`Gmail API`** in Google Cloud Console → APIs & Services → Library.
- **Admin Panel hidden:** Add your verified Supabase email to `ADMIN_EMAILS` (or via **Admin Panel → Admins & Roles**).
- If port 3000 is busy, set `PORT` to a free port and update your local redirects.
- **SQLite unavailable:** Ensure Node.js `>= 22.5.0` (`node -v`).

</details>

---

<div align="center">
  <sub>Built by <a href="https://ascentcircle.in"><strong>Ascent Circle</strong></a> · If MailPilot Studio helps you, give it a ⭐!</sub>
</div>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/footer-still.svg">
  <img src="docs/footer.svg" width="100%" alt="MailPilot Studio by Ascent Circle">
</picture>
