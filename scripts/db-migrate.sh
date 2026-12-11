#!/usr/bin/env bash
# Canlı bazaya yeni migrasiyaları yazır (yalnız hələ yazılmamışları), hər birini ayrıca tranzaksiyada.
# GitHub Actions-dan işləyir: SUPABASE_DB_URL secret lazımdır.
set -euo pipefail
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL secret yoxdur}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/supabase/migrations"
BASELINE="$(cat "$DIR/.baseline" 2>/dev/null || echo 0000)"
PSQL=(psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -X -q)

"${PSQL[@]}" -c "create table if not exists public._mida_migrations (name text primary key, applied_at timestamptz not null default now());
                 alter table public._mida_migrations enable row level security;"

# ilk dəfə: əl ilə yazılmış köhnə migrasiyaları «yazılıb» kimi qeyd et
if [ "$("${PSQL[@]}" -tA -c "select count(*) from public._mida_migrations")" = "0" ]; then
  for f in "$DIR"/[0-9]*.sql; do
    n="$(basename "$f")"
    if [[ "${n:0:4}" < "$BASELINE" || "${n:0:4}" == "$BASELINE" ]]; then
      "${PSQL[@]}" -c "insert into public._mida_migrations(name) values ('$n') on conflict do nothing"
    fi
  done
  echo "Baza ilə başlanğıc: $BASELINE-ə qədər qeyd olundu"
fi

applied=0
for f in "$DIR"/[0-9]*.sql; do
  n="$(basename "$f")"
  done_="$("${PSQL[@]}" -tA -c "select 1 from public._mida_migrations where name = '$n'")"
  [ "$done_" = "1" ] && continue
  echo "→ $n"
  # migrasiya və qeyd eyni tranzaksiyada: xəta olsa heç nə yazılmır
  { cat "$f"; echo; echo "insert into public._mida_migrations(name) values ('$n');"; } | "${PSQL[@]}" -1 -f -
  applied=$((applied + 1))
done
echo "Yazıldı: $applied migrasiya"
