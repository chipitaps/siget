import { anotar } from './bitacora.js';
import { ErrorApp } from './errores.js';
import { huellaToken } from './seguridad.js';

export const nombreCookie = 'siget_sesion';

export function leerCookie(req, nombre) {
  const cabecera = req.headers.cookie ?? '';
  for (const parte of cabecera.split(';')) {
    const [clave, ...resto] = parte.trim().split('=');
    if (clave === nombre) {
      return resto.join('=');
    }
  }
  return null;
}

export function protegerOrigen(req, res, next) {
  const modifica = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (modifica && req.get('x-requested-with') !== 'siget') {
    throw new ErrorApp(403, 'Petición rechazada por seguridad');
  }
  next();
}

export function cargarSesion(pool) {
  return async (req, res, next) => {
    const token = leerCookie(req, nombreCookie);
    if (token) {
      const { rows } = await pool.query(
        `SELECT u.id, u.nombre, u.usuario, r.nombre AS rol
           FROM sesiones s
           JOIN usuarios u ON u.id = s.usuario_id
           JOIN roles r ON r.id = u.rol_id
          WHERE s.token_hash = $1 AND s.expira_en > now() AND u.activo`,
        [huellaToken(token)],
      );
      req.usuario = rows[0] ?? null;
    }
    next();
  };
}

export function exigirSesion(req, res, next) {
  if (!req.usuario) {
    throw new ErrorApp(401, 'Debes iniciar sesión');
  }
  next();
}

export function soloAdministrador(pool) {
  return async (req, res, next) => {
    if (req.usuario.rol !== 'ADMINISTRADOR') {
      await anotar(pool, req, 'ACCESO_DENEGADO', `${req.method} ${req.originalUrl}`);
      throw new ErrorApp(403, 'Esta acción requiere autorización del administrador');
    }
    next();
  };
}

export function registrarPeticiones(req, res, next) {
  const inicio = process.hrtime.bigint();
  res.on('finish', () => {
    const milisegundos = Number(process.hrtime.bigint() - inicio) / 1e6;
    const usuario = req.usuario?.usuario ?? '-';
    console.log(`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${milisegundos.toFixed(1)}ms usuario=${usuario} ip=${req.ip}`);
  });
  next();
}
