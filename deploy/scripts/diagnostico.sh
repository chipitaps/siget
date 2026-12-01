#!/usr/bin/env bash
set -uo pipefail

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta este script con sudo" >&2
    exit 1
fi

PUERTO_APP="${PUERTO_APP:-3100}"

titulo() {
    printf '\n===== %s =====\n' "$1"
}

ejecutar() {
    printf '\n$ %s\n' "$*"
    "$@" 2>&1
}

titulo "Sistema operativo"
ejecutar cat /etc/os-release
ejecutar uname -r
ejecutar hostname -I
ejecutar uptime
ejecutar free -h
ejecutar df -h /

titulo "Versiones instaladas"
ejecutar nginx -v
ejecutar node -v
ejecutar psql --version
ejecutar certbot --version

titulo "Servicios"
for servicio in nginx siget postgresql; do
    printf '%-22s activo=%s  arranque=%s\n' "$servicio" \
        "$(systemctl is-active "$servicio")" "$(systemctl is-enabled "$servicio")"
done
ejecutar systemctl status nginx --no-pager --lines=0
ejecutar systemctl status siget --no-pager --lines=0
ejecutar systemctl list-timers siget-respaldo.timer certbot.timer --no-pager

titulo "Nginx y comprobaciones HTTP"
ejecutar nginx -t
ejecutar curl -sS "http://127.0.0.1:${PUERTO_APP}/api/salud"

titulo "Puertos en escucha"
ejecutar ss -tulnp

titulo "Procesos y recursos de la aplicación"
ejecutar ps -o pid,ppid,user,%cpu,%mem,rss,etime,cmd -C node,nginx
printf '\n$ ps -u postgres\n'
ps -u postgres -o pid,%cpu,%mem,rss,etime,cmd
ejecutar systemctl show siget --property=MainPID,MemoryCurrent,MemoryMax,CPUUsageNSec,TasksCurrent,TasksMax,NRestarts
ejecutar du -sh /opt/siget /var/www/siget /var/backups/siget /var/lib/postgresql

titulo "Permisos"
ejecutar ls -ld /etc/siget /opt/siget /var/www/siget /var/backups/siget
ejecutar ls -l /etc/siget

titulo "Registros"
ejecutar journalctl -u nginx -n 30 --no-pager
ejecutar journalctl -u siget -n 30 --no-pager
ejecutar tail -n 15 /var/log/nginx/siget.access.log
ejecutar tail -n 15 /var/log/nginx/siget.error.log
printf '\n$ tail -n 15 /var/log/postgresql/*.log\n'
tail -n 15 /var/log/postgresql/*.log
ejecutar journalctl -u siget-respaldo -n 10 --no-pager

titulo "Respaldos"
ejecutar ls -lh /var/backups/siget
