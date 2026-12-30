#!/usr/bin/env bash
# Local, disposable test database. No external DB settings or service credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${VF_PGBIN:?Set VF_PGBIN to a trusted PostgreSQL bin directory}"
p=$VF_PGBIN
d=$(mktemp -d)
umask 077
export LD_LIBRARY_PATH="$p/../lib" PGPASSWORD=$(node -p 'crypto.randomUUID()') PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGDATABASE=postgres
echo "$PGPASSWORD" > "$d/pw"
"$p/initdb" -D "$d/data" -U postgres -A scram-sha-256 --pwfile="$d/pw" --no-locale --encoding=UTF8 >/dev/null
"$p/pg_ctl" -D "$d/data" -l "$d/postgres.log" -o "-h 127.0.0.1 -p 5432 -k ''" -w start
trap '"$p/pg_ctl" -D "$d/data" -m fast -w stop; rm -rf "$d"' EXIT
node -e 'const c=new (require("module").createRequire(require("path").resolve("../../lib/db/package.json"))("pg").Client)();c.connect().then(()=>c.query("create database workspace_test")).finally(()=>c.end())'
WORKSPACE_TEST_POSTGRES=1 node --test --test-concurrency=2 $(find scripts -maxdepth 1 -name 'test-*.mjs' ! -name test-agentshield-package.mjs |sort)
