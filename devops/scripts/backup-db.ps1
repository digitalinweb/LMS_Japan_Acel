param(
    [string]$ContainerName = "lms-acel-postgres",
    [string]$DbUser = "acel",
    [string]$DbName = "lms_acel",
    [string]$BackupDir = (Join-Path $PSScriptRoot "..\backups"),
    [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$OutputFile = Join-Path $BackupDir "${DbName}_${Timestamp}.sql"

Write-Host "[BACKUP] Membuat backup database '$DbName' ke '$OutputFile'..."

if (Get-Command docker -ErrorAction SilentlyContinue) {
    docker exec $ContainerName pg_dump -U $DbUser -d $DbName --no-owner --no-acl | Out-File -FilePath $OutputFile -Encoding utf8
    if ($LASTEXITCODE -ne 0) {
        throw "Backup via Docker gagal dengan exit code $LASTEXITCODE."
    }
} elseif (Get-Command pg_dump -ErrorAction SilentlyContinue) {
    pg_dump -U $DbUser -d $DbName --no-owner --no-acl -f $OutputFile
    if ($LASTEXITCODE -ne 0) {
        throw "Backup via pg_dump lokal gagal dengan exit code $LASTEXITCODE."
    }
} else {
    throw "Docker maupun pg_dump tidak ditemukan di PATH."
}

$Cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Filter "${DbName}_*.sql" |
    Where-Object { $_.LastWriteTime -lt $Cutoff } |
    ForEach-Object {
        Write-Host "[BACKUP] Menghapus backup lama: $($_.Name)"
        Remove-Item -LiteralPath $_.FullName -Force
    }

Write-Host "[BACKUP] Selesai: $OutputFile"
