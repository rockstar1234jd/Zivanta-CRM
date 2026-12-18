#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

docker compose up -d postgres
export SPRING_PROFILES_ACTIVE=dev
cd "$REPO_ROOT/backend"
./mvnw spring-boot:run
