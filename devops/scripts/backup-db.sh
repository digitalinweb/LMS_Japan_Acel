#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${CONTAINER_NAME:-lms-acel-postgres}"
DB_USER="${POSTGRES_USER:-acel}"
DB_NAME="${POSTGRES_DB:-lms_acel}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${SCRIPT_DIR}/../backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "${BACKUP_DIR}"

TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"
OUTPUT_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.sql.gz"

echo "[BACKUP] Membuat backup database '${DB_NAME}' ke '${OUTPUT_FILE}'..."

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
  docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --no-owner --no-acl | gzip > "${OUTPUT_FILE}"
elif command -v pg_dump >/dev/null 2>&1; then
  pg_dump -U "${DB_USER}" -d "${DB_NAME}" --no-owner --no-acl | gzip > "${OUTPUT_FILE}"
else
  echo "[BACKUP] ERROR: Container '${CONTAINER_NAME}' tidak berjalan dan pg_dump tidak ditemukan." >&2
  exit 1
fi

echo "[BACKUP] Membersihkan backup lebih tua dari ${RETENTION_DAYS} hari..."
find "${BACKUP_DIR}" -type f -name "${DB_NAME}_*.sql*" -mtime +"${RETENTION_DAYS}" -delete

echo "[BACKUP] Selesai: ${OUTPUT_FILE}"
