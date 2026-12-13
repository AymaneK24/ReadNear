#!/usr/bin/env bash
# Same as seed-local.sh, for a deployed environment (default: preview). Never run it on production without deciding to.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV="${1:-preview}"
node scripts/build-seed.mjs
while IFS=$'\t' read -r email name; do
  [ -z "$email" ] && continue
  openssl rand -base64 24 | aws amplifygen3 backend user create --env "$ENV" --email "$email" --name "$name" --email-verified >/dev/null 2>&1 \
    && echo "created $email" || echo "exists  $email"
done < scripts/demo-readers.txt
aws amplifygen3 backend seed --env "$ENV"
