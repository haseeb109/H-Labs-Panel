#!/usr/bin/env bash
# Asli Postgres par database ka test (alag, aarzi cluster).
set -euo pipefail
B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); H=$(cd "$(dirname "$0")" && pwd)
R=(); if [ "$(id -u)" = 0 ]; then chown postgres "$D"; R=(runuser -u postgres --); fi
trap '"${R[@]}" "$B/pg_ctl" -D "$D/d" stop -m immediate >/dev/null 2>&1; rm -rf "$D"' EXIT
"${R[@]}" "$B/initdb" -D "$D/d" >/dev/null
"${R[@]}" "$B/pg_ctl" -D "$D/d" -w -o "-k $D -c listen_addresses=''" -l "$D/log" start >/dev/null
psql -q -h "$D" -U postgres -f "$H/db.sql"
