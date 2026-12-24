# Zivanta CRM & Service Operations Management

Offline-first modular monolith for precision instrument calibration and supply operations (*Accuracy Builds Trust*).

## Architecture
- **Backend (`backend/`):** Java 21 LTS (`--release 21`), Spring Boot 3.5.6, Spring Web MVC, Spring Security (cookie sessions via `spring-session-jdbc` + CSRF), Spring Data JPA, Flyway (`V1`–`V6`), PostgreSQL 16.8, OpenPDF 2.0.3 (`NotoSans` `₹` glyph).
- **Frontend (`frontend/`):** React 18, TypeScript (strict), Vite 6, Tailwind CSS, `decimal.js`, `jsPDF`, Dexie.js (IndexedDB v5), Workbox PWA (`vite-plugin-pwa`).
- **Operations & CI (`vercel.json`, `infrastructure/`, `scripts/`, `.github/`):** Vercel Services full-stack config (`frontend` + Spring Boot `container`), multi-stage backend `Dockerfile`, Nginx reverse proxy with CSP & SW cache headers, GitHub Actions CI, and SHA-256 verified PostgreSQL + attachments backup/restore scripts.
- **Documentation (`docs/`):**
  - [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
  - [Database ERD](docs/ERD.md)
  - [API Reference](docs/API.md)
  - [User Manual](docs/USER_MANUAL.md)
  - [Deployment & Backup Runbook](docs/DEPLOYMENT.md)
  - [Requirements Traceability](docs/TRACEABILITY.md)
  - [Test Plan](docs/TEST_PLAN.md) & [Sprint Progress](docs/PROGRESS.md)

## Quick Start (Local Development)

1. **Prerequisites:** Java 21+ (JDK 21 or JDK 25), Node.js 22+, Docker Desktop.
2. **Environment (optional override):**
   ```bash
   cp .env.example .env
   ```
3. **Start PostgreSQL:**
   ```bash
   docker compose up -d postgres
   ```
4. **Run Backend (Windows PowerShell — recommended):**
   ```powershell
   .\scripts\dev-backend.ps1
   ```
   *(Linux/macOS: `./scripts/dev-backend.sh`)*
5. **Run Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
6. **Open:** `http://localhost:5173` (API proxied to `http://localhost:8080/api/v1`).
   - Dev demo credentials (seeded only under `dev` profile): `admin@zivanta-demo.local` / `ChangeMe@Local123!`

## Testing & Verification
- **Backend:** `.\mvnw.cmd test` (inside `backend/` with Docker Desktop running for Testcontainers PostgreSQL 16.8).
- **Frontend Unit & Build:** `npm run lint && npm test && npm run build` (inside `frontend/`).
- **Browser E2E & Accessibility:** `npx playwright test` (inside `frontend/` with backend running on `8080` and `vite preview --port 5173`).

## Source PDFs
Place local reference PDFs inside `reference/`. This folder is gitignored and must never be committed.
