#!/bin/sh
# 等待 GoTrue 健康后，按文件名顺序应用 supabase/migrations。
# 已记录在 supabase_migrations.schema_migrations 的文件会跳过。
# 补跑时使用: docker compose run --rm --no-deps migrate
# STOP_BEFORE=002_clothing_categories.sql 可在该文件之前停住，便于回填演练。
set -eu
export LC_ALL=C

: "${PGHOST:=db}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=wardrobe}"
: "${PGPASSWORD:?PGPASSWORD is required}"
: "${MIGRATIONS_DIR:=/migrations}"
: "${WAIT_SECONDS:=120}"
: "${STOP_BEFORE:=}"

echo "waiting for auth.users on ${PGHOST}/${PGDATABASE}"
i=0
until psql -v ON_ERROR_STOP=1 -c "SELECT 1 FROM auth.users LIMIT 0" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -ge "$WAIT_SECONDS" ]; then
    echo "timed out waiting for GoTrue to create auth.users" >&2
    exit 1
  fi
  sleep 1
done

psql -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

for file in "$MIGRATIONS_DIR"/*.sql; do
  version=$(basename "$file")
  if [ -n "$STOP_BEFORE" ] && [ "$version" = "$STOP_BEFORE" ]; then
    echo "stop before ${version}"
    exit 0
  fi
  applied=$(psql -tA -c "SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '${version}'")
  if [ "$applied" = "1" ]; then
    echo "skip ${version}"
    continue
  fi
  echo "apply ${version}"
  psql -v ON_ERROR_STOP=1 -f "$file"
  psql -v ON_ERROR_STOP=1 -c "INSERT INTO supabase_migrations.schema_migrations (version) VALUES ('${version}')"
done

psql -v ON_ERROR_STOP=1 -c "NOTIFY pgrst, 'reload schema'" || true
echo "migrations complete"
