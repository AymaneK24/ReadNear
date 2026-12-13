#!/usr/bin/env bash
# Creates the prototype's sample readers on the LOCAL stack and loads seed.sql.
# Their passwords are random and thrown away: they are demo profiles, nobody signs in as them.
# For a deployed environment use scripts/seed-env.sh <env>.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/build-seed.mjs
while IFS=$'\t' read -r email name; do
  [ -z "$email" ] && continue
  openssl rand -base64 24 | aws amplifygen3 local backend user create --email "$email" --name "$name" --email-verified >/dev/null 2>&1 \
    && echo "created $email" || echo "exists  $email"
done < scripts/demo-readers.txt
aws amplifygen3 local backend seed
