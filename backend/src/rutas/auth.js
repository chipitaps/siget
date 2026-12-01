import { Router } from 'express';
import { anotar } from '../bitacora.js';
import { transaccion } from '../db.js';
import { ErrorApp } from '../errores.js';
import { exigirSesion, leerCookie, nombreCookie } from '../middleware.js';
import { cifrarClave, huellaToken, nuevoToken, verificarClave } from '../seguridad.js';
import { claveNueva, nombreUsuario, texto } from '../validacion.js';

export function rutasAuth(pool, configuracion) {
  const rutas = Router();
  const claveSenuelo = cifrarClave(nuevoToken());
  const opcionesCookie = {
    httpOnly: true,
    secure: configuracion.cookieSegura,
    sameSite: 'strict',
    path: '/',
  };

  rutas.post('/registro', async (req, res) => {
    const nombre = texto(req.body?.nombre, 'El nombre', 3, 80);
    const usuario = nombreUsuario(req.body?.usuario);
    const hash = await cifrarClave(claveNueva(req.body?.clave));
    await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        `INSERT INTO usuarios (nombre, usuario, clave_hash, rol_id, activo)
         VALUES ($1, $2, $3, 2, false) RETURNING id`,
        [nombre, usuario, hash],
      );
      await anotar(cliente, req, 'REGISTRO', usuario, rows[0].id);
    });
    res.status(201).json({ mensaje: 'Cuenta creada. Un administrador debe activarla antes de ingresar.' });
  });

  rutas.post('/login', async (req, res) => {
    const usuario = typeof req.body?.usuario === 'string' ? req.body.usuario.trim().toLowerCase().slice(0, 30) : '';
    const clave = typeof req.body?.clave === 'string' ? req.body.clave.slice(0, 128) : '';
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.usuario, u.clave_hash, u.activo, r.nombre AS rol
         FROM usuarios u JOIN roles r ON r.id = u.rol_id
        WHERE u.usuario = $1`,
      [usuario],
    );
    const cuenta = rows[0];
    const coincide = await verificarClave(clave, cuenta?.clave_hash ?? (await claveSenuelo));
    if (!cuenta || !coincide) {
      await anotar(pool, req, 'LOGIN_FALLIDO', usuario, cuenta?.id ?? null);
      throw new ErrorApp(401, 'Usuario o contraseña incorrectos');
    }
    if (!cuenta.activo) {
      await anotar(pool, req, 'LOGIN_CUENTA_INACTIVA', usuario, cuenta.id);
      throw new ErrorApp(403, 'La cuenta aún no está activa');
    }
    const token = nuevoToken();
    await transaccion(pool, async (cliente) => {
      await cliente.query('DELETE FROM sesiones WHERE expira_en <= now()');
      await cliente.query(
        `INSERT INTO sesiones (token_hash, usuario_id, expira_en)
         VALUES ($1, $2, now() + make_interval(hours => $3))`,
        [huellaToken(token), cuenta.id, configuracion.horasSesion],
      );
      await anotar(cliente, req, 'LOGIN', usuario, cuenta.id);
    });
    res.cookie(nombreCookie, token, { ...opcionesCookie, maxAge: configuracion.horasSesion * 3600 * 1000 });
    res.json({ id: cuenta.id, nombre: cuenta.nombre, usuario: cuenta.usuario, rol: cuenta.rol });
  });

  rutas.post('/logout', exigirSesion, async (req, res) => {
    await pool.query('DELETE FROM sesiones WHERE token_hash = $1', [huellaToken(leerCookie(req, nombreCookie))]);
    await anotar(pool, req, 'LOGOUT', req.usuario.usuario);
    res.clearCookie(nombreCookie, opcionesCookie);
    res.status(204).end();
  });

  rutas.get('/yo', exigirSesion, (req, res) => {
    res.json(req.usuario);
  });

  rutas.post('/clave', exigirSesion, async (req, res) => {
    const actual = typeof req.body?.actual === 'string' ? req.body.actual.slice(0, 128) : '';
    const nueva = claveNueva(req.body?.nueva);
    const { rows } = await pool.query('SELECT clave_hash FROM usuarios WHERE id = $1', [req.usuario.id]);
    if (!(await verificarClave(actual, rows[0].clave_hash))) {
      throw new ErrorApp(400, 'La contraseña actual no es correcta');
    }
    const hash = await cifrarClave(nueva);
    await transaccion(pool, async (cliente) => {
      await cliente.query('UPDATE usuarios SET clave_hash = $1 WHERE id = $2', [hash, req.usuario.id]);
      await cliente.query(
        'DELETE FROM sesiones WHERE usuario_id = $1 AND token_hash <> $2',
        [req.usuario.id, huellaToken(leerCookie(req, nombreCookie))],
      );
      await anotar(cliente, req, 'CAMBIO_CLAVE', req.usuario.usuario);
    });
    res.status(204).end();
  });

  return rutas;
}
