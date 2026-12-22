#!/usr/bin/env bash
# Prueba manual (no CI) de la migración 062 sobre un Postgres 16 desechable.
# Uso:   bash supabase/tests/run-062.sh
# Env:   MIGRACION=<ruta>  migración a aplicar (por defecto la 062)
# Requiere Docker. El contenedor se borra al salir. Sale con 0 solo si todas las aserciones pasan.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRACION="${MIGRACION:-$RAIZ/supabase/migrations/062_no_ejecutada_condicionado.sql}"
PRUEBA="$RAIZ/supabase/tests/062_no_ejecutada_condicionado.test.sql"
CONTENEDOR="eyc-062-test-$$"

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
docker cp "$MIGRACION" "$CONTENEDOR:/work/062.sql"
docker cp "$PRUEBA" "$CONTENEDOR:/work/prueba.sql"

docker exec "$CONTENEDOR" psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -X -q -o /dev/null -f /work/prueba.sql
echo "OK: 062 aplicada dos veces y todas las aserciones pasaron"
