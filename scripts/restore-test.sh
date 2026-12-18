#!/usr/bin/env bash
# Restores a backup into a scratch database and prints collection counts.
# Never restores over the live database.
# Usage: RESTORE_MONGODB_URI=mongodb://... ./scripts/restore-test.sh backups/file.archive.gz
set -euo pipefail

ARCHIVE="${1:?Usage: restore-test.sh <archive.gz>}"
: "${RESTORE_MONGODB_URI:?Set RESTORE_MONGODB_URI (a scratch server or database)}"
SOURCE_DB="${SOURCE_DB:-saathi_business}"
TEST_DB="${RESTORE_TEST_DB:-saathi_restore_test}"

if [ "$SOURCE_DB" = "$TEST_DB" ]; then
  echo "Refusing to restore over the source database." >&2
  exit 1
fi

mongorestore \
  --uri "$RESTORE_MONGODB_URI" \
  --gzip \
  --archive="$ARCHIVE" \
  --nsFrom="$SOURCE_DB.*" \
  --nsTo="$TEST_DB.*" \
  --drop

echo "Collections restored into $TEST_DB:"
mongosh "$RESTORE_MONGODB_URI" --quiet --eval "
  const db = db.getSiblingDB('$TEST_DB');
  db.getCollectionNames().sort().forEach((name) => {
    print(name.padEnd(28), db.getCollection(name).countDocuments());
  });
"

mongosh "$RESTORE_MONGODB_URI" --quiet --eval "db.getSiblingDB('$TEST_DB').dropDatabase()"
echo "Restore verified; scratch database dropped."
