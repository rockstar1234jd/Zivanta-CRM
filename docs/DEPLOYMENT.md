# Zivanta CRM Deployment, Backup & Operations Runbook

## 1. Environment Configuration
Copy `.env.example` to `.env` before starting production or staging services. Never use development demo credentials in production (`zivanta.seed.demo` defaults to `false` outside the `dev` profile).

Required production variables:
- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`
- `POSTGRES_HOST`, `POSTGRES_PORT`
- `SESSION_COOKIE_SECURE=true` (when served behind TLS/HTTPS)
- `ZIVANTA_STORAGE_PATH=/var/zivanta/storage` (persistent volume for private attachments)
- `ZIVANTA_CORS_ALLOWED_ORIGINS` (leave blank when served same-origin through Nginx)

## 2. Container & Reverse Proxy Topology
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
