#!/usr/bin/env bash
set -euo pipefail

BASE="${SIGET_BD:-siget}"
DESTINO="${SIGET_RESPALDOS:-/var/backups/siget}"
CONSERVAR="${SIGET_CONSERVAR:-14}"

umask 077
marca="$(date +%Y-%m-%d_%H-%M-%S)"
nombre="siget_${marca}.dump"

pg_dump --format=custom --compress=9 --file="$DESTINO/$nombre.parcial" "$BASE"
pg_restore --list "$DESTINO/$nombre.parcial" > /dev/null
mv "$DESTINO/$nombre.parcial" "$DESTINO/$nombre"
(cd "$DESTINO" && sha256sum "$nombre" > "$nombre.sha256")

find "$DESTINO" -maxdepth 1 -name 'siget_*.dump' | sort -r | tail -n +$((CONSERVAR + 1)) |
    while read -r antiguo; do
        rm -f -- "$antiguo" "$antiguo.sha256"
    done

echo "Respaldo creado: $DESTINO/$nombre ($(du -h "$DESTINO/$nombre" | cut -f1))"
