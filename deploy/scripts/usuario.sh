#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta este script con sudo" >&2
    exit 1
fi

if [[ $# -lt 2 ]]; then
    echo "Uso: sudo $0 <usuario> \"<Nombre completo>\" [ADMINISTRADOR|OPERADOR]" >&2
    exit 1
fi

set -a
. /etc/siget/siget.env
set +a

cd /opt/siget/backend
node scripts/crear-usuario.js --usuario "$1" --nombre "$2" --rol "${3:-OPERADOR}"
