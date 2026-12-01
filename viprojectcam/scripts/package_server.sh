#!/usr/bin/env bash
# Empaqueta la app para el servidor: compila (modo servidor) y junta servidor + app + catálogo.
#   bash scripts/package_server.sh [salida.tar.gz]
# El paquete lleva el catálogo interno (data/catalog.json): no publicarlo.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-viprojectcam-servidor.tar.gz}"
npm run build:server
TMP="$(mktemp -d)"
mkdir -p "$TMP/viprojectcam/data"
cp -r dist server "$TMP/viprojectcam/"
rm -rf "$TMP/viprojectcam/server/data"
if [ -f src/data/catalog.local.json ]; then
  cp src/data/catalog.local.json "$TMP/viprojectcam/data/catalog.json"
else
  echo "Aviso: no hay src/data/catalog.local.json; el servidor usará el catálogo de prueba." >&2
fi
tar -czf "$OUT" -C "$TMP" viprojectcam
rm -rf "$TMP"
echo "Paquete listo: $OUT"
