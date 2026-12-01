#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta este script con sudo" >&2
    exit 1
fi

BASE="siget_pruebas"

como_postgres() {
    (cd /tmp && runuser -u postgres -- "$@")
}

set -a
. /etc/siget/migracion.env
. /etc/siget/siget.env
set +a

como_postgres dropdb --if-exists --force "$BASE"
como_postgres createdb --owner=siget_owner "$BASE"
trap 'como_postgres dropdb --if-exists --force "$BASE"' EXIT

cd /opt/siget/backend
PRUEBAS_ADMIN="${DATABASE_URL_MIGRACION%/*}/$BASE" \
PRUEBAS_APP="${DATABASE_URL%/*}/$BASE" \
node --test --test-concurrency=1 --test-reporter=spec "test/*.test.js"
