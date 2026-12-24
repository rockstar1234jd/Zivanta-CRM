# Zivanta CRM Deployment, Backup & Operations Runbook

## 1. Environment Configuration
Copy `.env.example` to `.env` before starting production or staging services. Never use development demo credentials in production (`zivanta.seed.demo` defaults to `false` unless explicitly enabled).

Required production variables:
- `DATABASE_URL` (auto-parsed from `postgresql://...` / `postgres://...`, e.g. Neon or Supabase Postgres), **or** discrete `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`
- `SESSION_COOKIE_SECURE=true` (when served behind HTTPS/Vercel)
- `ZIVANTA_STORAGE_PATH=/var/zivanta/storage` (persistent volume for private attachments)
- `ZIVANTA_CORS_ALLOWED_ORIGINS` (leave blank when served same-origin through Nginx or Vercel Services)

## 2. Vercel Full-Stack Deployment (Vercel Services — Beta)
Root [vercel.json](../vercel.json) configures **Vercel Services** so both the Vite PWA frontend and Spring Boot container backend deploy together under one origin (eliminating `/api/*` `404` and cross-origin cookie issues):
1. Connect a managed PostgreSQL database (for example **Neon** via `vercel integration add neon`, which injects `DATABASE_URL`) in the Vercel project.
2. Set project Environment Variables on Vercel:
   - `SESSION_COOKIE_SECURE=true`
   - Optional initial staging/demo bootstrap (remove after creating your real admin user): `ZIVANTA_SEED_DEMO=true` (uses `admin@zivanta.com` / `admin@123` unless `ZIVANTA_DEMO_ADMIN_EMAIL` & `ZIVANTA_DEMO_ADMIN_PASSWORD` are overridden).
3. Push to `main` (or run `vercel --prod`). Vercel routes `/api/(.*)` and `/actuator/(.*)` to the Spring Boot `backend/` container (`PORT` auto-detected via `${PORT:${SERVER_PORT:8080}}`, sessions stored in PostgreSQL via `spring-session-jdbc`) and `/(.*)` to `frontend/`.
   - *Note on Vercel Function limits*: Direct HTTP request/response bodies on Vercel Functions cap at `4.5 MB`, and container disk is ephemeral across scale-to-zero restarts. For persistent >4.5 MB PO/attachment storage, run the self-hosted Docker/Nginx stack below or wire object storage.

## 3. Container & Reverse Proxy Topology (Self-Hosted Docker + Nginx)
- **PostgreSQL 16.8 (`compose.yml`)**: Holds transactional data, Flyway schema history (`V1`–`V4`), and `domain_change_feed` sync log.
- **Spring Boot Backend (`backend/Dockerfile`)**: Java 21 / Eclipse Temurin JRE Alpine container exposing `:8080` and health endpoint `/actuator/health`.
- **Nginx Reverse Proxy (`infrastructure/nginx/nginx.conf`)**:
  - Serves built Vite/Workbox PWA static bundle (`frontend/dist`) on `/`.
  - Forces `no-cache, no-store` on `/sw.js`, `/registerSW.js`, and `/manifest.webmanifest`.
  - Proxies `/api/` and `/actuator/health` same-origin to `backend:8080` with `client_max_body_size 25m`.
  - Enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Content-Security-Policy`.

## 3. Daily Backup & Verified Restore Drill
### Creating a Backup
Windows PowerShell:
```powershell
.\scripts\backup.ps1 -ContainerName zivanta-crm-postgres -DbUser zivanta_app -DbName zivanta_crm
```
Linux/macOS:
```bash
./scripts/backup.sh
```
This creates a timestamped directory under `./backups/zivanta_backup_<timestamp>/` containing compressed `database.dump`, `database.dump.sha256`, and `attachments.zip` (or `.tar.gz`).

### Restoring & Verifying
1. Stop write traffic (`backend` container) before production restore, or target a clean verification container first.
2. Run restore with checksum verification:
   ```powershell
   .\scripts\restore.ps1 -BackupDir .\backups\zivanta_backup_<timestamp> -Force
   ```
3. Verify `flyway_schema_history`, table row counts (`companies`, `clients`, `quotations`, `work_orders`, `invoices`, `payments`), and `/actuator/health` (`status: UP`).
