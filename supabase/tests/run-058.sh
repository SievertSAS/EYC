#!/usr/bin/env bash
# Prueba manual (no CI) de la migración 058 sobre un Postgres 16 desechable.
# Uso:   bash supabase/tests/run-058.sh
# Env:   MIGRACION=<ruta>  migración a aplicar (por defecto la 058; sirve para el RED)
# Requiere Docker. Sale con 0 solo si ambas aplicaciones y todas las aserciones pasan.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRACION="${MIGRACION:-$RAIZ/supabase/migrations/058_periapical_datos.sql}"
PRUEBA="$RAIZ/supabase/tests/058_periapical_datos.test.sql"
CONTENEDOR="eyc-058-test-$$"

cleanup() { docker rm -f "$CONTENEDOR" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --rm --name "$CONTENEDOR" -e POSTGRES_PASSWORD=test postgres:16-alpine >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$CONTENEDOR" psql -h 127.0.0.1 -U postgres -tAc 'select 1' >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$CONTENEDOR" psql -h 127.0.0.1 -U postgres -tAc 'select 1' >/dev/null

docker exec "$CONTENEDOR" mkdir -p /work
docker cp "$MIGRACION" "$CONTENEDOR:/work/058.sql"
docker cp "$PRUEBA" "$CONTENEDOR:/work/prueba.sql"

docker exec "$CONTENEDOR" psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -X -q -o /dev/null -f /work/prueba.sql
echo "OK: 058 aplicada dos veces y todas las aserciones pasaron"
