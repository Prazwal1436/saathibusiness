#!/usr/bin/env bash
# Creates a compressed MongoDB archive and prunes old ones.
# Usage: MONGODB_URI=... ./scripts/backup.sh
set -euo pipefail

: "${MONGODB_URI:?Set MONGODB_URI}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/saathi-$STAMP.archive.gz"

mongodump --uri "$MONGODB_URI" --gzip --archive="$FILE"

find "$BACKUP_DIR" -name 'saathi-*.archive.gz' -mtime +"$RETENTION_DAYS" -delete

echo "Backup written: $FILE"
echo "Restore test: RESTORE_MONGODB_URI=... ./scripts/restore-test.sh $FILE"
