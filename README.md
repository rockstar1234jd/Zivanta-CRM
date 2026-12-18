# Zivanta CRM & Service Operations Management

Offline-first modular monolith for precision instrument calibration and supply operations (*Accuracy Builds Trust*).

## Architecture
- **Backend (`backend/`):** Java 21 LTS, Spring Boot, Spring Web MVC, Spring Security (cookie sessions + CSRF), Spring Data JPA, Flyway, PostgreSQL 16.
- **Frontend (`frontend/`):** React, TypeScript (strict), Vite, Tailwind CSS, Dexie.js (IndexedDB), Workbox PWA (`vite-plugin-pwa`).
- **Documentation (`docs/`):** Implementation plan, ERD, ADRs, requirements traceability, test plan, and sprint progress.

## Quick Start (Local Development)

1. **Prerequisites:** Java 21+ (if `JAVA_HOME` points to JDK 17, use JDK 21 or JDK 25), Node.js 22+, Docker Desktop.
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
   Or manually (ensuring `JAVA_HOME` is JDK 21+ and `dev` profile is active):
   ```powershell
   $env:JAVA_HOME = "C:\Program Files\Java\jdk-25.0.2"
   $env:SPRING_PROFILES_ACTIVE = "dev"
   cd backend
   .\mvnw.cmd spring-boot:run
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

## Source PDFs
Place local reference PDFs inside `reference/`. This folder is gitignored and must never be committed.
