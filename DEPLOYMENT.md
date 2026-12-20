# OLIVER BEAUTY LOUNGE — DEPLOYMENT & SECURITY GUIDE

## 1. Security Model & Limitations (No In-App Login)

By requirement, this internal system is operated by **one manager** and has **no in-app authentication, login screens, or user roles**.

### Critical Security Limitations
1. **Anyone who can reach the application URL can view and modify salon and client PII** (names, mobile numbers, emails, dates of birth, visit history, revenue).
2. **Frontend-only checks are not security.** Keeping SQLite access strictly server-side prevents direct client DB access, **but** the React web app and API routes themselves must NOT be exposed on the open public internet without a network/edge access barrier.

### Required Access Restrictions Before Entering Real Customer Data
Do **not** enter real customer data on an unprotected public URL. Place the deployment behind one of the following boundaries:
1. **Cloudflare Zero Trust / Cloudflare Access (Free up to 50 users, Commercial OK):** Put your domain or Cloudflare Tunnel behind Cloudflare Access requiring email OTP / Google SSO for the manager's email before any request reaches the Node.js server.
2. **Private VPN / Tailscale / WireGuard:** Host on a salon mini-PC or VPS inside a private tailnet so only the manager's authorized devices can open the app.
3. **Edge / Reverse Proxy Basic Auth + IP Allowlist:** Enforce authentication at Nginx / Caddy / Cloudflare before forwarding to `npm run start`.

---

## 2. Hosting Provider Evaluation (SQLite + Commercial Use)

Because the database uses **SQLite (`data/oliver-beauty-lounge.db`)**, the host must provide a **persistent filesystem volume** (ephemeral serverless functions like Vercel Hobby lose local SQLite files on every cold start and Vercel Hobby prohibits commercial use).

| Hosting Option | Commercial Use on Free / Low-Cost Tier? | Persistent Disk for SQLite? | Notes |
|---|---|---|---|
| **Salon PC / Mac / Mini-Server + Cloudflare Tunnel + Cloudflare Access** | **Yes (Free)** | **Yes (Local SSD)** | Zero monthly cost, 100% data ownership, private access via Cloudflare Zero Trust. |
| **Fly.io (1 shared-cpu VM + 1GB Persistent Volume)** | **Yes** | **Yes (Persistent Volume)** | Low-cost (~$2–5/mo or pay-as-you-go), native Node.js 24 container (`npm run start`). |
| **Railway / Render Starter / VPS (Hetzner, DigitalOcean)** | **Yes** | **Yes (Persistent Disk)** | Native Node.js 24, reliable always-on process for SQLite + SSE real-time updates. |
| **Vercel Hobby** | **No** (Non-commercial only) | **No** (Ephemeral FS) | Not compatible with commercial use or local SQLite file persistence. |

> **Recommended Production Setup:** Build the Vite React bundle (`npm run build`) and run the Node.js 24 server (`npm run start`) with a persistent `/app/data` volume on a private VPS / Fly.io / salon computer behind **Cloudflare Tunnel + Cloudflare Access**.

---

## 3. Environment Variables

```env
# Path to SQLite database file (defaults to ./data/oliver-beauty-lounge.db)
SQLITE_DB_PATH=./data/oliver-beauty-lounge.db
PORT=3001
```

---

## 4. Backup & Export Strategy
1. **Atomic SQLite Snapshot (`VACUUM INTO`):** Use the Settings page backup button or an automated daily cron job running `sqlite3 data/oliver-beauty-lounge.db "VACUUM INTO '/backups/oliver-$(date +%F).db'"` so WAL transactions are safely checkpointed into a clean single-file backup.
2. **CSV / Excel Exports:** Export appointments, revenue, and staff metrics from the Reports dashboard regularly.
3. **JSON Full Export:** Export all tables as a portable JSON archive from Settings.
