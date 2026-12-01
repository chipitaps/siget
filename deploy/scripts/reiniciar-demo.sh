#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta este script con sudo" >&2
    exit 1
fi

read -r -p "Se borran productos, movimientos, conteos y bitácora (los usuarios se conservan). Escribe REINICIAR: " respuesta
[[ "$respuesta" == "REINICIAR" ]] || { echo "Cancelado"; exit 1; }

systemctl start siget-respaldo.service

(cd /tmp && runuser -u postgres -- psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 --dbname=siget) <<'SQL'
BEGIN;
SET LOCAL session_replication_role = replica;
TRUNCATE movimientos, auditoria_detalles, auditorias, productos, categorias, bitacora, sesiones RESTART IDENTITY;
COMMIT;
SQL

set -a
. /etc/siget/siget.env
set +a

cd /opt/siget/backend
node scripts/sembrar.js --usuario "${1:-admin}"
echo "Inventario inicial restablecido"
