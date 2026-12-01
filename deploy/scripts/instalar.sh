#!/usr/bin/env bash
set -euo pipefail

DOMINIO="${DOMINIO:-}"
PUERTO_HTTP="${PUERTO_HTTP:-80}"
PUERTO_HTTPS="${PUERTO_HTTPS:-443}"
PUERTO_APP="${PUERTO_APP:-3100}"
TLS="${TLS:-autofirmado}"
CADDY_DELANTE="${CADDY_DELANTE:-no}"
VERSION_NODE="${VERSION_NODE:-v24.22.3}"

ORIGEN="$(cd "$(dirname "$0")/../.." && pwd)"
APP=/opt/siget
WEB=/var/www/siget
ACME=/var/www/siget-acme
CONFIG=/etc/siget
RESPALDOS=/var/backups/siget

paso() {
    printf '\n>>> %s\n' "$1"
}

como_postgres() {
    (cd /tmp && runuser -u postgres -- "$@")
}

if [[ $EUID -ne 0 ]]; then
    echo "Ejecuta el instalador con sudo" >&2
    exit 1
fi
if [[ -z "$DOMINIO" ]]; then
    echo "Uso: sudo DOMINIO=nombre.o.ip [PUERTO_HTTP=80] [PUERTO_HTTPS=443] [TLS=autofirmado|letsencrypt] bash $0" >&2
    exit 1
fi
if [[ "$TLS" != "autofirmado" && "$TLS" != "letsencrypt" ]]; then
    echo "TLS debe ser autofirmado o letsencrypt" >&2
    exit 1
fi

paso "Paquetes del sistema"
if [[ "$PUERTO_HTTP" != "80" ]] && ! command -v nginx > /dev/null; then
    cat > /usr/sbin/policy-rc.d <<'POLITICA'
#!/bin/sh
for argumento in "$@"; do
    case "$argumento" in
        nginx | nginx.service) exit 101 ;;
    esac
done
exit 0
POLITICA
    chmod 755 /usr/sbin/policy-rc.d
    trap 'rm -f /usr/sbin/policy-rc.d' EXIT
fi
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
apt-get update -qq
apt-get install -y -qq nginx postgresql certbot openssl curl rsync ca-certificates xz-utils > /dev/null
rm -f /usr/sbin/policy-rc.d

paso "Node.js"
if ! command -v node > /dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
    arquitectura="$(dpkg --print-architecture | sed 's/amd64/x64/')"
    paquete="node-$VERSION_NODE-linux-$arquitectura.tar.xz"
    temporal="$(mktemp -d)"
    (
        cd "$temporal"
        curl -fsSLO "https://nodejs.org/dist/$VERSION_NODE/$paquete"
        curl -fsSLO "https://nodejs.org/dist/$VERSION_NODE/SHASUMS256.txt"
        grep " $paquete\$" SHASUMS256.txt | sha256sum --check
        mkdir -p /usr/local/lib/nodejs
        tar -xJf "$paquete" -C /usr/local/lib/nodejs
    )
    for binario in node npm npx; do
        ln -sf "/usr/local/lib/nodejs/node-$VERSION_NODE-linux-$arquitectura/bin/$binario" "/usr/local/bin/$binario"
    done
    rm -rf "$temporal"
fi
node -v

paso "Usuario del servicio y carpetas"
id siget > /dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin siget
install -d -m 755 -o root -g root "$APP" "$WEB" "$ACME"
install -d -m 750 -o root -g siget "$CONFIG"
install -d -m 750 -o postgres -g postgres "$RESPALDOS"

paso "Base de datos PostgreSQL"
systemctl enable --now postgresql > /dev/null
if [[ ! -f "$CONFIG/siget.env" ]]; then
    clave_owner="$(openssl rand -hex 24)"
    clave_app="$(openssl rand -hex 24)"
    como_postgres psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 <<SQL
SELECT 'CREATE ROLE siget_owner LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siget_owner')\gexec
SELECT 'CREATE ROLE siget_app LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siget_app')\gexec
ALTER ROLE siget_owner PASSWORD '$clave_owner';
ALTER ROLE siget_app PASSWORD '$clave_app';
SQL
    (
        umask 077
        cat > "$CONFIG/siget.env" <<ENV
DATABASE_URL=postgresql://siget_app:$clave_app@127.0.0.1:5432/siget
HOST=127.0.0.1
PUERTO=$PUERTO_APP
SESION_HORAS=8
COOKIE_SEGURA=true
NODE_ENV=production
ENV
        cat > "$CONFIG/migracion.env" <<ENV
DATABASE_URL_MIGRACION=postgresql://siget_owner:$clave_owner@127.0.0.1:5432/siget
ENV
    )
    chown root:siget "$CONFIG/siget.env"
    chmod 640 "$CONFIG/siget.env"
    chmod 600 "$CONFIG/migracion.env"
fi
if [[ "$(como_postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'siget'")" != "1" ]]; then
    como_postgres createdb --owner=siget_owner siget
fi
como_postgres psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 <<'SQL'
REVOKE CONNECT, TEMPORARY ON DATABASE siget FROM PUBLIC;
GRANT CONNECT ON DATABASE siget TO siget_app;
SQL

paso "Código de la aplicación"
rsync -a --delete --exclude node_modules "$ORIGEN/backend" "$ORIGEN/database" "$ORIGEN/deploy" "$APP/"
rsync -a --delete "$ORIGEN/frontend/" "$WEB/"
(cd "$APP/backend" && npm ci --omit=dev --no-audit --no-fund --silent)
chown -R root:root "$APP" "$WEB"
chmod -R u=rwX,go=rX "$APP" "$WEB"
chmod 755 "$APP"/deploy/scripts/*.sh

paso "Migraciones"
(
    set -a
    . "$CONFIG/migracion.env"
    set +a
    cd "$APP/backend" && node scripts/migrar.js
)

paso "Servicios systemd"
install -m 644 "$APP"/deploy/systemd/siget.service "$APP"/deploy/systemd/siget-respaldo.service \
    "$APP"/deploy/systemd/siget-respaldo.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable siget.service > /dev/null 2>&1
systemctl restart siget.service
systemctl enable --now siget-respaldo.timer > /dev/null 2>&1

paso "Certificado inicial"
if [[ ! -f "$CONFIG/tls.crt" ]]; then
    if [[ "$DOMINIO" =~ ^[0-9.]+$ ]]; then
        nombre_alterno="IP:$DOMINIO"
    else
        nombre_alterno="DNS:$DOMINIO"
    fi
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 365 \
        -subj "/CN=$DOMINIO" -addext "subjectAltName=$nombre_alterno" \
        -keyout "$CONFIG/tls.key" -out "$CONFIG/tls.crt" 2> /dev/null
    chmod 600 "$CONFIG/tls.key"
fi

escribir_nginx() {
    local certificado="$1" llave="$2" destino="$DOMINIO" hsts=""
    [[ "$PUERTO_HTTPS" == "443" ]] || destino="$DOMINIO:$PUERTO_HTTPS"
    if [[ "$TLS" == "letsencrypt" && "$PUERTO_HTTPS" == "443" ]]; then
        hsts='add_header Strict-Transport-Security "max-age=31536000" always;'
    fi
    sed -e "s|__DOMINIO__|$DOMINIO|g" \
        -e "s|__PUERTO_HTTP__|$PUERTO_HTTP|g" \
        -e "s|__PUERTO_HTTPS__|$PUERTO_HTTPS|g" \
        -e "s|__PUERTO_APP__|$PUERTO_APP|g" \
        -e "s|__DESTINO_HTTPS__|$destino|g" \
        -e "s|__CERTIFICADO__|$certificado|g" \
        -e "s|__LLAVE__|$llave|g" \
        -e "s|__HSTS__|$hsts|g" \
        "$APP/deploy/nginx/siget.conf.plantilla" > /etc/nginx/sites-available/siget
}

paso "Nginx"
install -d /etc/nginx/snippets
install -m 644 "$APP/deploy/nginx/siget-proxy.conf" /etc/nginx/snippets/siget-proxy.conf
en_uso="/etc/letsencrypt/live/$DOMINIO"
if [[ "$TLS" == "letsencrypt" && -f "$en_uso/fullchain.pem" ]]; then
    escribir_nginx "$en_uso/fullchain.pem" "$en_uso/privkey.pem"
else
    escribir_nginx "$CONFIG/tls.crt" "$CONFIG/tls.key"
fi
ln -sf /etc/nginx/sites-available/siget /etc/nginx/sites-enabled/siget
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx > /dev/null 2>&1
systemctl restart nginx

if [[ "$CADDY_DELANTE" == "si" ]]; then
    paso "Reenvío del puerto 80 desde Caddy"
    install -d /etc/caddy/sitios
    sed -e "s|__DOMINIO__|$DOMINIO|g" -e "s|__PUERTO_HTTP__|$PUERTO_HTTP|g" \
        "$APP/deploy/caddy/siget.caddy.plantilla" > /etc/caddy/sitios/siget.caddy
    chmod 644 /etc/caddy/sitios/siget.caddy
    if ! grep -q '^import /etc/caddy/sitios/\*.caddy' /etc/caddy/Caddyfile; then
        copia="/etc/caddy/Caddyfile.antes-de-siget"
        cp -p /etc/caddy/Caddyfile "$copia"
        printf '\nimport /etc/caddy/sitios/*.caddy\n' >> /etc/caddy/Caddyfile
        if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile > /dev/null 2>&1; then
            cp -p "$copia" /etc/caddy/Caddyfile
            echo "Caddy rechazó la configuración; se restauró la anterior" >&2
            exit 1
        fi
    fi
    systemctl reload caddy
fi

if command -v ufw > /dev/null && ufw status | grep -q '^Status: active'; then
    paso "Cortafuegos"
    ufw allow "$PUERTO_HTTP/tcp" > /dev/null
    ufw allow "$PUERTO_HTTPS/tcp" > /dev/null
    ufw status
fi

if [[ "$TLS" == "letsencrypt" && ! -f "$en_uso/fullchain.pem" ]]; then
    paso "Certificado de Let's Encrypt"
    if [[ -n "${CORREO:-}" ]]; then
        contacto=(--email "$CORREO")
    else
        contacto=(--register-unsafely-without-email)
    fi
    certbot certonly --webroot --webroot-path "$ACME" --domain "$DOMINIO" \
        --non-interactive --agree-tos "${contacto[@]}" --deploy-hook "systemctl reload nginx"
    escribir_nginx "$en_uso/fullchain.pem" "$en_uso/privkey.pem"
    nginx -t
    systemctl reload nginx
fi

if [[ "$TLS" == "letsencrypt" ]]; then
    paso "Renovación automática del certificado"
    systemctl enable --now certbot.timer > /dev/null 2>&1
    systemctl is-active certbot.timer
fi

paso "Comprobación"
for intento in $(seq 1 20); do
    if curl -fsS "http://127.0.0.1:$PUERTO_APP/api/salud"; then
        break
    fi
    [[ $intento -lt 20 ]] || { journalctl -u siget -n 30 --no-pager; exit 1; }
    sleep 1
done
echo
curl -fsSk --resolve "$DOMINIO:$PUERTO_HTTPS:127.0.0.1" "https://$DOMINIO:$PUERTO_HTTPS/api/salud" 2> /dev/null \
    || curl -fsSk -H "Host: $DOMINIO" "https://127.0.0.1:$PUERTO_HTTPS/api/salud"
echo
echo "SIGET instalado: https://$DOMINIO$([[ "$PUERTO_HTTPS" == "443" ]] || echo ":$PUERTO_HTTPS")"
