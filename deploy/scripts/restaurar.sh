#!/usr/bin/env bash
set -euo pipefail

DESTINO="${SIGET_RESPALDOS:-/var/backups/siget}"
BASE="siget"
PRUEBA="siget_restauracion"
modo="verificar"
archivo=""

for argumento in "$@"; do
    case "$argumento" in
        --produccion) modo="produccion" ;;
        --conservar) modo="conservar" ;;
        *) archivo="$argumento" ;;
    esac
done

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta este script con sudo" >&2
    exit 1
fi

if [[ -z "$archivo" ]]; then
    archivo="$(find "$DESTINO" -maxdepth 1 -name 'siget_*.dump' | sort -r | head -n 1)"
fi

if [[ ! -f "$archivo" ]]; then
    echo "No se encontró ningún respaldo en $DESTINO" >&2
    exit 1
fi

como_postgres() {
    (cd /tmp && runuser -u postgres -- "$@")
}

consulta() {
    como_postgres psql --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 --dbname="$1" --command="$2"
}

crear_base() {
    como_postgres createdb --owner=siget_owner "$1"
    consulta postgres "REVOKE CONNECT, TEMPORARY ON DATABASE $1 FROM PUBLIC" > /dev/null
    consulta postgres "GRANT CONNECT ON DATABASE $1 TO siget_app" > /dev/null
}

cargar() {
    como_postgres pg_restore --exit-on-error --dbname="$1" < "$archivo"
}

echo "Respaldo: $archivo"
(cd "$(dirname "$archivo")" && sha256sum --check "$(basename "$archivo").sha256")

if [[ "$modo" == "produccion" ]]; then
    read -r -p "Se reemplazará la base '$BASE' con este respaldo. Escribe RESTAURAR para continuar: " respuesta
    [[ "$respuesta" == "RESTAURAR" ]] || { echo "Cancelado"; exit 1; }
    systemctl start siget-respaldo.service
    systemctl stop siget.service
    como_postgres dropdb --force "$BASE"
    crear_base "$BASE"
    cargar "$BASE"
    systemctl start siget.service
    echo "Base restaurada y servicio iniciado"
    exit 0
fi

como_postgres dropdb --if-exists --force "$PRUEBA"
crear_base "$PRUEBA"
cargar "$PRUEBA"

printf '\n%-22s %12s %12s  %s\n' "Tabla" "Producción" "Restaurada" "Resultado"
fallos=0
for tabla in usuarios categorias productos movimientos auditorias auditoria_detalles bitacora; do
    original="$(consulta "$BASE" "SELECT count(*) FROM $tabla")"
    copia="$(consulta "$PRUEBA" "SELECT count(*) FROM $tabla")"
    resultado="coincide"
    [[ "$original" == "$copia" ]] || { resultado="DIFIERE"; fallos=1; }
    printf '%-22s %12s %12s  %s\n' "$tabla" "$original" "$copia" "$resultado"
done

huella="SELECT md5(string_agg(codigo || ':' || existencia, ',' ORDER BY codigo)) FROM productos"
if [[ "$(consulta "$BASE" "$huella")" == "$(consulta "$PRUEBA" "$huella")" ]]; then
    echo "Existencias por producto: idénticas"
else
    echo "Existencias por producto: DIFIEREN"
    fallos=1
fi

descuadres="$(consulta "$PRUEBA" "SELECT count(*) FROM (SELECT p.id FROM productos p LEFT JOIN movimientos m ON m.producto_id = p.id GROUP BY p.id HAVING p.existencia <> coalesce(sum(m.existencia_resultante - m.existencia_anterior), 0)) x")"
echo "Productos cuya existencia no cuadra con su historial: $descuadres"
[[ "$descuadres" == "0" ]] || fallos=1

if [[ "$modo" == "conservar" ]]; then
    echo "La base de prueba '$PRUEBA' se conserva"
else
    como_postgres dropdb --force "$PRUEBA"
    echo "Base de prueba eliminada"
fi

if [[ $fallos -eq 0 ]]; then
    echo "RESTAURACIÓN VERIFICADA"
else
    echo "La copia no coincide con producción (¿hubo cambios después del respaldo?)" >&2
    exit 1
fi
