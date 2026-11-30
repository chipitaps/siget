# SIGET · Sistema Integral de Gestión de Existencias y Trazabilidad

Aplicación web progresiva (PWA) para el control de inventario de la Tornillería **El Tornillo Maestro**.
Proyecto integrador de Sistemas Operativos, IV semestre, FESC (2026-II).

**Autores:** Alonso Esteban García Sandoval · Leyder Sebastian Penilla Rodríguez
**Docente:** Robinson Damián Gómez Sánchez

## Qué hace

| Requisito | Implementación |
|---|---|
| RF-01 Autenticación y roles | Registro (queda pendiente de activación), inicio y cierre de sesión, roles Administrador y Operador, contraseñas con scrypt |
| RF-02 Catálogo | Código único, categoría, medida, material, unidad, precios, stock mínimo y estado |
| RF-03 Entradas y salidas | Transacciones con bloqueo de fila; sin cantidades cero, negativas ni salidas mayores a la existencia |
| RF-04 Trazabilidad | Producto, tipo, cantidad, existencia anterior y resultante, fecha, usuario y justificación; historial inmutable |
| RF-05 Auditoría física | Conteo sin modificar existencias, diferencias documentadas, ajuste solo con autorización del administrador |
| RF-06 Panel | Indicadores calculados desde la base de datos |
| RF-07 Acceso móvil | Interfaz adaptable, instalable como PWA |

## Arquitectura

```
Navegador / PWA ──HTTPS──> Nginx ──┬── archivos estáticos (/var/www/siget)
 (computador o celular)            │
                                   └── /api ──HTTP 127.0.0.1:3100──> Node.js + Express (systemd: siget)
                                                                         │
                                                                         └── 127.0.0.1:5432 ──> PostgreSQL 16
                                                     systemd timer ──> pg_dump ──> /var/backups/siget
```

| Capa | Tecnología |
|---|---|
| Sistema operativo | Ubuntu Server 24.04 LTS (versión probada) |
| Servidor web y proxy inverso | Nginx |
| Backend | Node.js 22 o superior (probado con 24), Express 5, `pg` |
| Base de datos | PostgreSQL 16 |
| Frontend | HTML, CSS y JavaScript (módulos ES), sin paso de compilación |
| Procesos y tareas | systemd (servicio y temporizador) |
| TLS | Let's Encrypt con Certbot, o certificado autofirmado |

No se usa Docker ni contenedores.

## Estructura

```
backend/      API (src/), scripts de migración, usuarios y datos, pruebas (test/)
database/     migrations/ (esquema y permisos) y seeds/ (catálogo inicial)
frontend/     PWA: index.html, manifest.webmanifest, sw.js, css/, js/, iconos/
deploy/       nginx/, systemd/, caddy/ y scripts/ (instalar, respaldar, restaurar, diagnosticar)
```

## Instalación en un servidor Ubuntu

Requisitos: Ubuntu Server 24.04 LTS, acceso `sudo` y salida a Internet.

```bash
sudo apt update && sudo apt install -y git
git clone https://github.com/chipitaps/siget.git
cd siget
```

### Opción A: servidor local con certificado autofirmado

```bash
sudo DOMINIO=192.168.1.50 bash deploy/scripts/instalar.sh
```

Cambia la IP por la del servidor (`hostname -I`). El navegador mostrará una advertencia porque el certificado no está
firmado por una autoridad reconocida; los navegadores tampoco permiten instalar la PWA con un certificado no confiable.

### Opción B: dominio público con Let's Encrypt

```bash
sudo DOMINIO=siget.ejemplo.com TLS=letsencrypt CORREO=correo@ejemplo.com bash deploy/scripts/instalar.sh
```

Ejecutar el instalador con `TLS=letsencrypt` acepta las condiciones de uso de Let's Encrypt. Sin `CORREO` la cuenta se
registra sin dirección de contacto. La renovación la hace el temporizador `certbot.timer`.

### Opción C: servidor que ya tiene Caddy en los puertos 80 y 443

```bash
sudo DOMINIO=siget.ejemplo.com PUERTO_HTTP=8080 PUERTO_HTTPS=8443 TLS=letsencrypt CADDY_DELANTE=si \
     bash deploy/scripts/instalar.sh
```

Nginx escucha en 8080 y 8443. Caddy solo reenvía el puerto 80 de ese dominio para que Let's Encrypt pueda validarlo. El
sitio queda en `https://siget.ejemplo.com:8443`. En este modo no se envía HSTS, porque el navegador pasaría al puerto 443.

### Qué hace el instalador

1. Instala Nginx, PostgreSQL, Certbot y Node.js (descarga oficial verificada con SHA-256 si no está).
2. Crea el usuario de sistema `siget`, sin acceso de inicio de sesión.
3. Crea los roles `siget_owner` (migraciones) y `siget_app` (aplicación) con contraseñas aleatorias.
4. Escribe `/etc/siget/siget.env` (permisos 640) y `/etc/siget/migracion.env` (600).
5. Copia el código a `/opt/siget` y el frontend a `/var/www/siget`, instala dependencias y migra la base.
6. Activa los servicios `siget` y `siget-respaldo.timer`, configura Nginx, el certificado y el cortafuegos.

Se puede ejecutar de nuevo para actualizar: conserva contraseñas, certificado y datos.

## Primeros pasos

```bash
sudo bash /opt/siget/deploy/scripts/usuario.sh admin "Nombre del administrador" ADMINISTRADOR
sudo bash /opt/siget/deploy/scripts/usuario.sh operador "Nombre del operador" OPERADOR
sudo bash -c 'set -a; . /etc/siget/siget.env; cd /opt/siget/backend && node scripts/sembrar.js --usuario admin'
```

El script de usuarios muestra una contraseña generada una sola vez. Volver a ejecutarlo la restablece. El último comando
carga 25 referencias; para cargar solo las cinco de la prueba de aceptación, agrega `--solo-aceptacion`.

Los materiales, medidas, precios, stock mínimo y las 20 referencias adicionales son **datos de ejemplo**. Los códigos,
nombres y cantidades de TOR-001, TUE-001, ARA-001, PER-001 y REM-001 vienen de la guía.

## Administración

| Tarea | Comando |
|---|---|
| Estado | `systemctl status nginx siget postgresql` |
| Reiniciar | `sudo systemctl restart siget nginx postgresql` |
| Registros del backend | `sudo journalctl -u siget -f` |
| Registros de Nginx | `sudo tail -f /var/log/nginx/siget.access.log /var/log/nginx/siget.error.log` |
| Registros de PostgreSQL | `sudo tail -f /var/log/postgresql/*.log` |
| Puertos | `sudo ss -tulnp` |
| Diagnóstico completo | `sudo bash /opt/siget/deploy/scripts/diagnostico.sh` |
| Validar Nginx | `sudo nginx -t && sudo systemctl reload nginx` |

## Respaldos y restauración

`siget-respaldo.timer` ejecuta `respaldar.sh` cada día a las 2:00. Cada copia se llama
`siget_AAAA-MM-DD_HH-MM-SS.dump`, lleva su huella SHA-256 y se conservan las 14 más recientes.

```bash
sudo systemctl start siget-respaldo.service
systemctl list-timers siget-respaldo.timer
sudo bash /opt/siget/deploy/scripts/restaurar.sh
sudo bash /opt/siget/deploy/scripts/restaurar.sh /var/backups/siget/ARCHIVO.dump --produccion
```

Sin opciones, `restaurar.sh` carga la copia más reciente en una base temporal, la compara con producción y la elimina.
Con `--produccion` reemplaza la base real después de pedir confirmación y de sacar un respaldo previo.

Las copias quedan en el mismo servidor. Conviene descargarlas a otro equipo; contienen los hashes de las contraseñas.

## Pruebas

En el servidor (crean y eliminan la base `siget_pruebas`, no tocan los datos reales):

```bash
sudo bash /opt/siget/deploy/scripts/probar.sh
```

Son 40 pruebas: la prueba empresarial de aceptación y las reglas de negocio y seguridad, incluida una de veinte salidas
simultáneas.

## Desarrollo local

```bash
cd backend
npm install
export DATABASE_URL_MIGRACION=postgresql://siget_owner:...@127.0.0.1:5432/siget
export DATABASE_URL=postgresql://siget_app:...@127.0.0.1:5432/siget
npm run migrar
npm run usuario -- --usuario admin --nombre "Administrador" --rol ADMINISTRADOR
npm run sembrar
COOKIE_SEGURA=false npm start
```

El backend solo sirve `/api`. Para el frontend se necesita un servidor que entregue `frontend/` y reenvíe `/api` al
puerto 3100, como hace la configuración de Nginx.

## API

| Método y ruta | Rol |
|---|---|
| `POST /api/auth/registro`, `POST /api/auth/login` | Público |
| `POST /api/auth/logout`, `GET /api/auth/yo`, `POST /api/auth/clave` | Autenticado |
| `GET /api/panel`, `GET /api/categorias`, `GET /api/productos`, `GET /api/productos/:id` | Autenticado |
| `GET /api/movimientos`, `POST /api/movimientos` | Autenticado |
| `GET /api/auditorias`, `GET /api/auditorias/:id`, `POST /api/auditorias` | Autenticado |
| `POST /api/auditorias/detalles/:id/ajustar`, `.../rechazar` | Administrador |
| `POST /api/categorias`, `POST /api/productos`, `PUT /api/productos/:id`, `PATCH /api/productos/:id/estado` | Administrador |
| `GET /api/usuarios`, `PATCH /api/usuarios/:id`, `GET /api/bitacora` | Administrador |
| `GET /api/salud` | Público |

Las peticiones que modifican datos deben llevar la cabecera `X-Requested-With: siget`.

## Seguridad

- Contraseñas con scrypt (N=65536, r=8, p=2) y sal aleatoria.
- Sesiones en el servidor; en la base solo se guarda el SHA-256 del token. Cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- La cuenta de la aplicación no puede modificar ni borrar movimientos, conteos ni bitácora; además hay disparadores que
  lo impiden incluso al dueño de la base.
- Restricciones en la base: existencias no negativas, saldo coherente en cada movimiento y código único.
- Límite de intentos en Nginx, cabeceras de seguridad y TLS 1.2 y 1.3.
- El backend y PostgreSQL escuchan solo en `127.0.0.1`.
- El repositorio no contiene contraseñas ni claves.

## Alcance sin conexión

La PWA abre sin conexión y avisa que no hay servidor. Los datos del inventario no se guardan en el dispositivo y no se
pueden registrar movimientos sin conexión: así no quedan datos desactualizados ni información sensible en el celular.

## Créditos

Icono de la aplicación (basado en `bolt`) e iconos de la interfaz tomados de [Lucide](https://lucide.dev) (licencia ISC).
