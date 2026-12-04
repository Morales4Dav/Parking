#!/usr/bin/env bash
# Empaqueta la app para el servidor: compila (modo servidor) y junta servidor + app + catálogo.
#   ADMIN_EMAILS=nombre@visiotechsecurity.com bash scripts/package_server.sh [salida.tar.gz]
# Con ADMIN_EMAILS, el fichero del servicio del paquete ya lleva el administrador (no se guarda en el repositorio).
# El paquete lleva el catálogo interno (data/catalog.json): no publicarlo.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-viprojectcam-servidor.tar.gz}"
npm run build:server
TMP="$(mktemp -d)"
mkdir -p "$TMP/viprojectcam/data"
cp -r dist server "$TMP/viprojectcam/"
rm -rf "$TMP/viprojectcam/server/data"
if [ -n "${ADMIN_EMAILS:-}" ]; then
  sed -i "s|^Environment=ADMIN_EMAILS=.*|Environment=ADMIN_EMAILS=${ADMIN_EMAILS}|" "$TMP/viprojectcam/server/viprojectcam.service"
fi
if [ -f src/data/catalog.local.json ]; then
  cp src/data/catalog.local.json "$TMP/viprojectcam/data/catalog.json"
else
  echo "Aviso: no hay src/data/catalog.local.json; el servidor usará el catálogo de prueba." >&2
fi
if [ -f src/data/nvr.local.json ]; then
  cp src/data/nvr.local.json "$TMP/viprojectcam/data/nvr.json"
fi
if [ -d src/data/thumbs.local ]; then
  mkdir -p "$TMP/viprojectcam/data/thumbs"
  cp src/data/thumbs.local/* "$TMP/viprojectcam/data/thumbs/" 2>/dev/null || true
fi
tar -czf "$OUT" -C "$TMP" viprojectcam
rm -rf "$TMP"
echo "Paquete listo: $OUT"
