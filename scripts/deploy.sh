#!/usr/bin/env bash
# Deploy this project on the VPS: pull, install, verify, reload PM2.
# Usage (from anywhere in the repo): ./scripts/deploy.sh
# Optional: BRANCH=main APP_NAME=saathi-business ./scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

BRANCH="${BRANCH:-main}"
APP_NAME="${APP_NAME:-saathi-business}"

echo "→ Pulling origin/$BRANCH"
git pull --ff-only origin "$BRANCH"

echo "→ Installing exact dependencies"
npm ci

echo "→ Release gate: lint, TypeScript, tests and production build"
npm run verify

echo "→ Reloading PM2 app $APP_NAME"
pm2 startOrReload ecosystem.config.cjs --only "$APP_NAME"
pm2 save

echo "✓ Deployed. Follow logs with: pm2 logs $APP_NAME --lines 50"
