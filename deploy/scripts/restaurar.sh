#!/usr/bin/env bash
set -euo pipefail

DESTINO="${SIGET_RESPALDOS:-/var/backups/siget}"
BASE="${SIGET_BD:-siget}"
NUEVA="${BASE}_nueva"
ANTERIOR="${BASE}_anterior"
PRUEBA="${BASE}_restauracion"
TABLAS="usuarios categorias productos movimientos auditorias auditoria_detalles bitacora"
modo="restaurar"
conservar="no"
archivo=""

ayuda() {
    cat <<TEXTO
Uso:
  sudo bash $0                       restaura la copia más reciente
  sudo bash $0 ARCHIVO               restaura la copia indicada
  sudo bash $0 --verificar [ARCHIVO] prueba la copia sin tocar los datos
  sudo bash $0 --conservar [ARCHIVO] como --verificar y conserva la base de prueba

ARCHIVO puede ser la ruta completa o solo el nombre que aparece en $DESTINO.
TEXTO
}

for argumento in "$@"; do
    case "$argumento" in
        --verificar) modo="verificar" ;;
        --conservar) modo="verificar"; conservar="si" ;;
        --produccion) modo="restaurar" ;;
        --ayuda | -h) ayuda; exit 0 ;;
        -*) echo "Opción desconocida: $argumento" >&2; ayuda >&2; exit 1 ;;
        *)
            [[ -z "$archivo" ]] || { echo "Indica un solo archivo" >&2; exit 1; }
            archivo="$argumento"
            ;;
    esac
done

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta este script con sudo" >&2
    exit 1
fi

if [[ -z "$archivo" ]]; then
    archivo="$(find "$DESTINO" -maxdepth 1 -name 'siget_*.dump' | sort -r | head -n 1)"
elif [[ ! -f "$archivo" && -f "$DESTINO/$archivo" ]]; then
    archivo="$DESTINO/$archivo"
fi

if [[ ! -f "$archivo" ]]; then
    echo "No se encontró el respaldo. Disponibles en $DESTINO:" >&2
    find "$DESTINO" -maxdepth 1 -name 'siget_*.dump' -printf '  %f\n' | sort -r >&2
    exit 1
fi

como_postgres() {
    (cd /tmp && runuser -u postgres -- "$@")
}

consulta() {
    como_postgres psql --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --dbname="$1" --command="$2"
}

existe() {
    [[ "$(consulta postgres "SELECT 1 FROM pg_database WHERE datname = '$1'")" == "1" ]]
}

borrar_base() {
    if existe "$1"; then
        como_postgres dropdb --force "$1"
    fi
}

cargar_en() {
    borrar_base "$1"
    como_postgres createdb --owner=siget_owner "$1"
    consulta postgres "REVOKE CONNECT, TEMPORARY ON DATABASE $1 FROM PUBLIC" > /dev/null
    consulta postgres "GRANT CONNECT ON DATABASE $1 TO siget_app" > /dev/null
    como_postgres pg_restore --exit-on-error --dbname="$1" < "$archivo"
}

comparar() {
    local actual="$1" copia="$2" tabla filas_actual filas_copia resultado
    diferencias=0
    printf '\n%-22s %12s %12s  %s\n' "Tabla" "Actual" "Copia" "Resultado"
    for tabla in $TABLAS; do
        filas_actual="$(consulta "$actual" "SELECT count(*) FROM $tabla" 2> /dev/null)" || filas_actual="-"
        filas_copia="$(consulta "$copia" "SELECT count(*) FROM $tabla")"
        resultado="coincide"
        [[ "$filas_actual" == "$filas_copia" ]] || { resultado="DIFIERE"; diferencias=1; }
        printf '%-22s %12s %12s  %s\n' "$tabla" "$filas_actual" "$filas_copia" "$resultado"
    done
    local huella="SELECT md5(string_agg(codigo || ':' || existencia, ',' ORDER BY codigo)) FROM productos"
    if existe "$actual" && [[ "$(consulta "$actual" "$huella")" == "$(consulta "$copia" "$huella")" ]]; then
        echo "Existencias por producto: idénticas"
    else
        echo "Existencias por producto: DIFIEREN"
        diferencias=1
    fi
}

descuadres() {
    consulta "$1" "SELECT count(*) FROM (SELECT p.id FROM productos p LEFT JOIN movimientos m ON m.producto_id = p.id GROUP BY p.id HAVING p.existencia <> coalesce(sum(m.existencia_resultante - m.existencia_anterior), 0)) x"
}

echo "Respaldo: $archivo"
if [[ ! -f "$archivo.sha256" ]]; then
    echo "Falta la huella $archivo.sha256: no se puede comprobar la copia" >&2
    exit 1
fi
(cd "$(dirname "$archivo")" && sha256sum --check "$(basename "$archivo").sha256")

if [[ "$modo" == "verificar" ]]; then
    trap '[[ "$conservar" == "si" ]] || borrar_base "$PRUEBA"' EXIT
    cargar_en "$PRUEBA"
    comparar "$BASE" "$PRUEBA"
    sin_cuadrar="$(descuadres "$PRUEBA")"
    echo "Productos cuya existencia no cuadra con su historial: $sin_cuadrar"
    [[ "$conservar" != "si" ]] || echo "La base de prueba '$PRUEBA' se conserva"
    if [[ $diferencias -eq 0 && "$sin_cuadrar" == "0" ]]; then
        echo "RESTAURACIÓN VERIFICADA"
        exit 0
    fi
    echo "La copia no coincide con los datos actuales (¿hubo cambios después del respaldo?)" >&2
    exit 1
fi

trap 'borrar_base "$NUEVA"' EXIT
cargar_en "$NUEVA"
sin_cuadrar="$(descuadres "$NUEVA")"
if [[ "$sin_cuadrar" != "0" ]]; then
    echo "La copia tiene $sin_cuadrar productos que no cuadran con su historial. No se restaura." >&2
    exit 1
fi
comparar "$BASE" "$NUEVA"

printf '\nLa base "%s" quedará como la copia. Lo registrado después de ella se pierde.\n' "$BASE"
read -r -p "Escribe RESTAURAR para continuar: " respuesta || respuesta=""
if [[ "$respuesta" != "RESTAURAR" ]]; then
    echo "Cancelado: no se cambió nada"
    exit 1
fi

conservar_anterior="no"
if [[ "$BASE" == "siget" ]]; then
    if existe "$BASE"; then
        if systemctl start siget-respaldo.service; then
            echo "Respaldo de seguridad de los datos actuales creado"
        else
            conservar_anterior="si"
            echo "No se pudo respaldar los datos actuales: se conservarán en la base $ANTERIOR" >&2
        fi
    fi
    systemctl stop siget.service
    trap 'borrar_base "$NUEVA"; systemctl start siget.service' EXIT
fi

if existe "$BASE"; then
    borrar_base "$ANTERIOR"
    consulta postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$BASE'" > /dev/null
    consulta postgres "ALTER DATABASE $BASE RENAME TO $ANTERIOR"
fi
if ! consulta postgres "ALTER DATABASE $NUEVA RENAME TO $BASE"; then
    existe "$ANTERIOR" && consulta postgres "ALTER DATABASE $ANTERIOR RENAME TO $BASE"
    echo "No se pudo activar la copia; se dejaron los datos anteriores" >&2
    exit 1
fi
[[ "$conservar_anterior" == "si" ]] || borrar_base "$ANTERIOR"
if [[ "$BASE" == "siget" ]]; then
    systemctl start siget.service
    echo "Backend: $(systemctl is-active siget.service)"
fi

echo "BASE RESTAURADA desde $(basename "$archivo")"
