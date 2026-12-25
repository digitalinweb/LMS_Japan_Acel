# Runbook DevOps — LMS Bahasa Jepang Acel Chanel

Panduan operasional infrastruktur lokal, deployment produksi, dan backup database harian.

## 1. Struktur Folder

```text
devops/
├── backups/                  # Output lokal backup PostgreSQL (diabaikan oleh Git)
├── nginx/
│   └── nginx.conf            # Reverse proxy /api & /uploads + static SPA fallback
├── scripts/
│   ├── backup-db.ps1         # Backup harian Windows (PowerShell)
│   └── backup-db.sh          # Backup harian Linux/macOS (Bash + gzip)
├── docker-compose.yml        # PostgreSQL lokal (+ optional backend profile "full")
├── docker-compose.prod.yml   # Stack produksi (PostgreSQL + Backend + Nginx)
└── Dockerfile.backend        # Multi-stage build Node.js 22 Alpine
```

## 2. Pengembangan Lokal

### Menjalankan PostgreSQL saja
```bash
docker compose -f devops/docker-compose.yml up -d postgres
```
Cek status:
```bash
docker compose -f devops/docker-compose.yml ps
```

### Menjalankan PostgreSQL + Backend di Docker
```bash
docker compose -f devops/docker-compose.yml --profile full up -d --build
```
Jalankan migrasi & seed di dalam container backend:
```bash
docker exec -it lms-acel-backend node dist/db/cli.js setup
```
*(Catatan: saat image runner produksi dipakai, Anda juga bisa menjalankan migrasi dari host dengan `DATABASE_URL` mengarah ke port 5432 container PostgreSQL: `cd backend && npm run db:setup`.)*

## 3. Deployment Produksi

1. Build frontend terlebih dahulu (saat UI selesai dikembangkan):
   ```bash
   cd frontend
   npm ci
   npm run build
   ```
2. Siapkan environment variables produksi (jangan commit file `.env`):
   ```env
   POSTGRES_USER=acel
   POSTGRES_PASSWORD=<password-kuat>
   POSTGRES_DB=lms_acel
   JWT_SECRET=<random-secret-minimal-32-karakter>
   COOKIE_SECURE=true
   CORS_ORIGIN=https://lms.domain-anda.com
   HTTP_PORT=80
   ```
3. Jalankan stack produksi:
   ```bash
   docker compose -f devops/docker-compose.prod.yml --env-file .env.prod up -d --build
   ```
4. Jalankan migrasi & seed awal (sekali saat pertama kali deploy):
   ```bash
   cd backend
   DATABASE_URL="postgresql://acel:<password>@<host>:5432/lms_acel" npm run db:migrate
   ```
   *(Tambahkan `npm run db:seed` hanya jika ingin data demo awal.)*

## 4. Backup Database Harian

Sesuai kebutuhan non-fungsional PRD, lakukan backup PostgreSQL setiap hari dengan retensi default 14 hari.

### Linux (Cron)
Jalankan `chmod +x devops/scripts/backup-db.sh` lalu tambahkan ke `crontab -e`:
```cron
0 2 * * * /path/to/LMS_Japan_Acel/devops/scripts/backup-db.sh >> /var/log/lms-acel-backup.log 2>&1
```

### Windows (Task Scheduler)
Jadwalkan task harian (mis. pukul 02:00) menjalankan:
```text
Program: powershell.exe
Arguments: -ExecutionPolicy Bypass -File "D:\digitalin\LMS_Japan_Acel\devops\scripts\backup-db.ps1"
```

### Restore Backup
```bash
# Linux (.sql.gz)
gunzip -c devops/backups/lms_acel_YYYYMMDD_HHMMSS.sql.gz | docker exec -i lms-acel-postgres psql -U acel -d lms_acel

# Windows (.sql)
Get-Content devops\backups\lms_acel_YYYYMMDD_HHMMSS.sql -Raw | docker exec -i lms-acel-postgres psql -U acel -d lms_acel
```
