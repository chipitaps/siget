<div align="center">

<img src="frontend/iconos/icono-192.png" alt="Icono de SIGET" width="96">

# SIGET

**Sistema Integral de Gestión de Existencias y Trazabilidad**<br>
Tornillería *El Tornillo Maestro*

![Ubuntu](https://img.shields.io/badge/Ubuntu-24.04_LTS-E95420?logo=ubuntu&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-1.24-009639?logo=nginx&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-instalable-5A0FC8?logo=pwa&logoColor=white)

Proyecto integrador de Sistemas Operativos · IV semestre · FESC 2026-II

**Alonso Esteban García Sandoval** · **Leyder Sebastian Penilla Rodríguez**<br>
Docente: Robinson Damián Gómez Sánchez

[Capturas](#capturas) · [Funciones](#funciones) · [Arquitectura](#arquitectura) · [Base de datos](#base-de-datos) · [Instalación](#instalación) · [Administración](#administración) · [Respaldos](#respaldos-y-restauración) · [Pruebas](#pruebas) · [Seguridad](#seguridad)

</div>

---

Aplicación web progresiva para controlar el inventario de una tornillería. Cada entrada, salida y ajuste queda
registrado con su responsable, su motivo y la existencia anterior y resultante. Se usa desde el computador o el celular y
corre sobre Ubuntu con los servicios instalados directamente, **sin Docker ni contenedores**.

## Capturas

| Inicio de sesión | Panel de control |
|:---:|:---:|
| ![Inicio de sesión](docs/capturas/inicio.png) | ![Panel de control](docs/capturas/panel.png) |
| **Movimientos: salida rechazada** | **Auditoría física** |
| ![Movimientos](docs/capturas/movimientos.png) | ![Auditoría física](docs/capturas/auditoria.png) |

**Trazabilidad de una referencia**

![Trazabilidad](docs/capturas/trazabilidad.png)

**En el celular**

![Vista móvil](docs/capturas/movil.png)

<sub>Capturas tomadas en un entorno de pruebas con datos de ejemplo.</sub>

## Funciones

| Requisito | Implementación |
|---|---|
| **RF-01** Autenticación y roles | Registro pendiente de activación, inicio y cierre de sesión, roles Administrador y Operador, contraseñas con scrypt |
| **RF-02** Catálogo | Código único, categoría, medida, material, unidad, precios, stock mínimo y estado |
| **RF-03** Entradas y salidas | Transacciones con bloqueo de fila; sin cantidades cero, negativas ni salidas mayores que la existencia |
| **RF-04** Trazabilidad | Producto, tipo, cantidad, existencia anterior y resultante, fecha, usuario y justificación; historial inmutable |
| **RF-05** Auditoría física | Conteo sin modificar existencias, diferencias documentadas y ajuste solo con autorización del administrador |
| **RF-06** Panel de control | Indicadores calculados desde la base de datos |
| **RF-07** Acceso móvil | Interfaz adaptable e instalable como PWA |

## Arquitectura

```mermaid
flowchart TD
    U["Navegador o PWA"] -->|HTTPS| N["Nginx"]
    N -->|archivos| W["/var/www/siget"]
    N -->|"/api · 127.0.0.1:3100"| B["Node.js + Express<br/>servicio siget"]
    B -->|"127.0.0.1:5432"| D[("PostgreSQL 16")]
    T["Temporizador de systemd"] -->|pg_dump| D
    T --> R["/var/backups/siget"]
```

| Capa | Tecnología |
|---|---|
| Sistema operativo | Ubuntu Server 24.04 LTS (versión probada) |
| Servidor web y proxy inverso | Nginx |
| Backend | Node.js 22 o superior (probado con 24), Express 5, `pg` |
| Base de datos | PostgreSQL 16 |
| Interfaz | HTML, CSS y JavaScript (módulos ES), sin paso de compilación |
| Procesos y tareas | systemd (servicio y temporizador) |
| TLS | Let's Encrypt con Certbot, o certificado autofirmado |

### Estructura del repositorio

```
backend/    API (src/), scripts de migración, usuarios y datos, y pruebas (test/)
database/   migrations/ (esquema y permisos) y seeds/ (catálogo inicial)
frontend/   PWA: páginas, manifest.webmanifest, sw.js, css/, js/ e iconos/
deploy/     nginx/, systemd/, caddy/ y scripts/ de instalación y operación
docs/       capturas de este documento
```

## Base de datos

Nueve tablas en PostgreSQL. El esquema está en [`001_esquema.sql`](database/migrations/001_esquema.sql) y los permisos en
[`002_permisos.sql`](database/migrations/002_permisos.sql).

```mermaid
erDiagram
    direction LR
    roles ||--o{ usuarios : "define"
    usuarios ||--o{ sesiones : "abre"
    usuarios |o--o{ bitacora : "genera"
    categorias ||--o{ productos : "agrupa"
    productos ||--o{ movimientos : "registra"
    usuarios ||--o{ movimientos : "realiza"
    usuarios ||--o{ auditorias : "crea"
    auditorias ||--o{ auditoria_detalles : "contiene"
    productos ||--o{ auditoria_detalles : "se cuenta en"
    usuarios |o--o{ auditoria_detalles : "resuelve"
    auditoria_detalles |o--o| movimientos : "origina el ajuste"

    roles {
        smallint id PK
        text nombre UK
    }
    usuarios {
        int id PK
        text nombre
        text usuario UK
        text clave_hash
        smallint rol_id FK
        boolean activo
        timestamptz creado_en
    }
    sesiones {
        text token_hash PK
        int usuario_id FK
        timestamptz creada_en
        timestamptz expira_en
    }
    categorias {
        int id PK
        text nombre UK
    }
    productos {
        int id PK
        text codigo UK
        text nombre
        int categoria_id FK
        text medida
        text material
        text unidad_medida
        numeric precio_compra
        numeric precio_venta
        int stock_minimo
        int existencia
        boolean activo
        timestamptz creado_en
        timestamptz actualizado_en
    }
    movimientos {
        bigint id PK
        int producto_id FK
        text tipo
        int cantidad
        int existencia_anterior
        int existencia_resultante
        timestamptz fecha
        int usuario_id FK
        text justificacion
        int auditoria_detalle_id FK, UK
    }
    auditorias {
        int id PK
        int creada_por FK
        timestamptz creada_en
        text observaciones
    }
    auditoria_detalles {
        int id PK
        int auditoria_id FK
        int producto_id FK
        int existencia_sistema
        int cantidad_contada
        int diferencia
        text nota
        text estado
        int resuelta_por FK
        timestamptz resuelta_en
        text motivo_resolucion
    }
    bitacora {
        bigint id PK
        timestamptz fecha
        int usuario_id FK
        text accion
        text detalle
        text ip
    }
```

| Regla | Cómo la garantiza la base |
|---|---|
| Código de producto único | Restricción `UNIQUE` |
| Sin existencias negativas | `CHECK (existencia >= 0)` |
| Saldo coherente en cada movimiento | `CHECK` según el tipo: entrada suma, salida resta, ajuste corrige |
| Un ajuste siempre nace de un conteo | `CHECK` que exige el detalle de auditoría |
| Una sola diferencia pendiente por producto | Índice único parcial |
| Historial inalterable | Permisos de `siget_app` y disparadores |
| Diferencia del conteo | Columna calculada: contado menos sistema |

<sub>La tabla auxiliar <code>migraciones</code> registra los scripts ya aplicados.</sub>

## Instalación

Requisitos: Ubuntu Server 24.04 LTS, acceso `sudo` y salida a Internet.

```bash
sudo apt update && sudo apt install -y git
git clone https://github.com/chipitaps/siget.git
cd siget
```

Después se elige **una** de estas opciones.

<details open>
<summary><b>A · Servidor local con certificado autofirmado</b></summary>

```bash
sudo DOMINIO=192.168.1.50 bash deploy/scripts/instalar.sh
```

Cambia la IP por la del servidor (`hostname -I`). El navegador mostrará una advertencia porque el certificado no está
firmado por una autoridad reconocida, y no permite instalar la PWA con un certificado en el que no confía.

</details>

<details>
<summary><b>B · Dominio público con Let's Encrypt</b></summary>

```bash
sudo DOMINIO=siget.ejemplo.com TLS=letsencrypt CORREO=correo@ejemplo.com bash deploy/scripts/instalar.sh
```

Ejecutar el instalador con `TLS=letsencrypt` acepta las condiciones de uso de Let's Encrypt. Sin `CORREO` la cuenta se
registra sin dirección de contacto. La renovación la hace el temporizador `certbot.timer`.

</details>

<details>
<summary><b>C · Servidor que ya tiene Caddy en los puertos 80 y 443</b></summary>

```bash
sudo DOMINIO=siget.ejemplo.com PUERTO_HTTP=8080 PUERTO_HTTPS=8443 TLS=letsencrypt CADDY_DELANTE=si \
     bash deploy/scripts/instalar.sh
```

Nginx escucha en 8080 y 8443. Caddy solo reenvía el puerto 80 de ese dominio para que Let's Encrypt pueda validarlo. El
sitio queda en `https://siget.ejemplo.com:8443`. En este modo no se envía HSTS, porque el navegador pasaría al puerto 443.

</details>

### Qué hace el instalador

1. Instala Nginx, PostgreSQL, Certbot y Node.js (descarga oficial verificada con SHA-256 si no está).
2. Crea el usuario de sistema `siget`, sin acceso de inicio de sesión.
3. Crea los roles `siget_owner` (migraciones) y `siget_app` (aplicación) con contraseñas aleatorias.
4. Escribe `/etc/siget/siget.env` (permisos 640) y `/etc/siget/migracion.env` (600).
5. Copia el código a `/opt/siget` y la interfaz a `/var/www/siget`, instala dependencias y migra la base.
6. Activa los servicios y temporizadores, y configura Nginx, el certificado y el cortafuegos.

Se puede ejecutar de nuevo para actualizar: conserva contraseñas, certificado y datos.

### Primeros pasos

```bash
sudo bash /opt/siget/deploy/scripts/usuario.sh admin "Nombre del administrador" ADMINISTRADOR
sudo bash /opt/siget/deploy/scripts/usuario.sh operador "Nombre del operador" OPERADOR
sudo bash -c 'set -a; . /etc/siget/siget.env; cd /opt/siget/backend && node scripts/sembrar.js --usuario admin'
```

El script de usuarios muestra una contraseña generada una sola vez; volver a ejecutarlo la restablece. El último comando
carga 25 referencias. Para cargar solo las cinco de la prueba de aceptación, agrega `--solo-aceptacion`.

> Los materiales, medidas, precios, stock mínimo y las 20 referencias adicionales son **datos de ejemplo**. Los códigos,
> nombres y cantidades de TOR-001, TUE-001, ARA-001, PER-001 y REM-001 vienen de la guía.

## Administración

| Tarea | Comando |
|---|---|
| Estado | `systemctl status nginx siget postgresql` |
| Reiniciar | `sudo systemctl restart postgresql siget nginx` |
| Registros del backend | `sudo journalctl -u siget -f` |
| Registros de Nginx | `sudo tail -f /var/log/nginx/siget.access.log /var/log/nginx/siget.error.log` |
| Registros de PostgreSQL | `sudo tail -f /var/log/postgresql/*.log` |
| Puertos | `sudo ss -tulnp` |
| Salud de la aplicación | `curl http://127.0.0.1:3100/api/salud` |
| Diagnóstico completo | `sudo bash /opt/siget/deploy/scripts/diagnostico.sh` |
| Validar y recargar Nginx | `sudo nginx -t && sudo systemctl reload nginx` |

Si el backend se detiene, Nginx entrega una página estática **502 Bad Gateway** que vuelve a la aplicación cuando el
servicio responde.

## Respaldos y restauración

`siget-respaldo.timer` ejecuta `respaldar.sh` cada día a las 2:00. Cada copia se llama
`siget_AAAA-MM-DD_HH-MM-SS.dump`, lleva su huella SHA-256 y se conservan las 14 más recientes.

```bash
sudo systemctl start siget-respaldo.service
systemctl list-timers siget-respaldo.timer
sudo bash /opt/siget/deploy/scripts/restaurar.sh --verificar
sudo bash /opt/siget/deploy/scripts/restaurar.sh
sudo bash /opt/siget/deploy/scripts/restaurar.sh siget_AAAA-MM-DD_HH-MM-SS.dump
```

| Comando | Efecto |
|---|---|
| `restaurar.sh --verificar [ARCHIVO]` | Carga la copia en una base temporal, la compara y la elimina. No toca los datos |
| `restaurar.sh` | Restaura la copia **más reciente** |
| `restaurar.sh ARCHIVO` | Restaura la copia indicada (ruta completa o solo el nombre) |

Antes de restaurar comprueba la huella SHA-256, carga la copia aparte, muestra las diferencias y pide escribir
`RESTAURAR`. Después saca un respaldo de seguridad y solo entonces cambia una base por la otra.

Las copias quedan en el mismo servidor. Conviene descargarlas a otro equipo; contienen los hashes de las contraseñas.

## Pruebas

En el servidor crean y eliminan la base `siget_pruebas`, sin tocar los datos reales:

```bash
sudo bash /opt/siget/deploy/scripts/probar.sh
```

Son **40 pruebas**: la prueba empresarial de aceptación y las reglas de negocio y seguridad, entre ellas veinte salidas
simultáneas sobre un mismo producto.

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

El backend solo sirve `/api`. Para la interfaz se necesita un servidor que entregue `frontend/` y reenvíe `/api` al
puerto 3100, como hace la configuración de Nginx.

## API

<details>
<summary><b>Ver rutas y roles</b></summary>

| Método y ruta | Rol |
|---|---|
| `POST /api/auth/registro`, `POST /api/auth/login` | Público |
| `GET /api/salud` | Público |
| `POST /api/auth/logout`, `GET /api/auth/yo`, `POST /api/auth/clave` | Autenticado |
| `GET /api/panel`, `GET /api/categorias`, `GET /api/productos`, `GET /api/productos/:id` | Autenticado |
| `GET /api/movimientos`, `POST /api/movimientos` | Autenticado |
| `GET /api/auditorias`, `GET /api/auditorias/:id`, `POST /api/auditorias` | Autenticado |
| `POST /api/auditorias/detalles/:id/ajustar`, `.../rechazar` | Administrador |
| `POST /api/categorias`, `POST /api/productos`, `PUT /api/productos/:id`, `PATCH /api/productos/:id/estado` | Administrador |
| `GET /api/usuarios`, `PATCH /api/usuarios/:id`, `GET /api/bitacora` | Administrador |

Las peticiones que modifican datos deben llevar la cabecera `X-Requested-With: siget`.

</details>

## Seguridad

- Contraseñas con scrypt (N=65536, r=8, p=2) y sal aleatoria.
- Sesiones en el servidor; en la base solo se guarda el SHA-256 del token. Cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- La cuenta de la aplicación no puede modificar ni borrar movimientos, conteos ni bitácora; además hay disparadores que
  lo impiden incluso al dueño de la base.
- Restricciones en la base: existencias no negativas, saldo coherente en cada movimiento y código único.
- Límite de intentos en Nginx, cabeceras de seguridad y TLS 1.2 y 1.3.
- El backend y PostgreSQL escuchan solo en `127.0.0.1`.
- El repositorio no contiene contraseñas ni claves.

### Alcance sin conexión

La PWA abre sin conexión y avisa que no hay servidor. Los datos del inventario no se guardan en el dispositivo y no se
pueden registrar movimientos sin conexión: así no quedan datos desactualizados ni información sensible en el celular.

## Créditos

Icono de la aplicación (basado en `bolt`) e iconos de la interfaz tomados de [Lucide](https://lucide.dev) (licencia ISC).
