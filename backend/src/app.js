import express from 'express';
import { ErrorApp, manejarErrores } from './errores.js';
import { cargarSesion, exigirSesion, protegerOrigen, registrarPeticiones, soloAdministrador } from './middleware.js';
import { rutasAuditorias } from './rutas/auditorias.js';
import { rutasAuth } from './rutas/auth.js';
import { rutasBitacora } from './rutas/bitacora.js';
import { rutasCategorias } from './rutas/categorias.js';
import { rutasMovimientos } from './rutas/movimientos.js';
import { rutasPanel } from './rutas/panel.js';
import { rutasProductos } from './rutas/productos.js';
import { rutasUsuarios } from './rutas/usuarios.js';

export function crearApp(pool, configuracion) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  if (configuracion.registrarPeticiones) {
    app.use(registrarPeticiones);
  }

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/salud', async (req, res) => {
    const conectada = await pool.query('SELECT 1').then(() => true, () => false);
    const cuerpo = conectada ? { estado: 'ok', baseDatos: 'ok' } : { estado: 'error', baseDatos: 'sin conexión' };
    res.status(conectada ? 200 : 503).type('json').send(`${JSON.stringify(cuerpo)}\n`);
  });

  app.use('/api', protegerOrigen, express.json({ limit: '50kb' }), cargarSesion(pool));

  const administrador = soloAdministrador(pool);

  app.use('/api/auth', rutasAuth(pool, configuracion));
  app.use('/api/panel', exigirSesion, rutasPanel(pool));
  app.use('/api/categorias', exigirSesion, rutasCategorias(pool, administrador));
  app.use('/api/productos', exigirSesion, rutasProductos(pool, administrador));
  app.use('/api/movimientos', exigirSesion, rutasMovimientos(pool));
  app.use('/api/auditorias', exigirSesion, rutasAuditorias(pool, administrador));
  app.use('/api/usuarios', exigirSesion, administrador, rutasUsuarios(pool));
  app.use('/api/bitacora', exigirSesion, administrador, rutasBitacora(pool));

  app.use('/api', () => {
    throw new ErrorApp(404, 'Recurso no encontrado');
  });

  app.use(manejarErrores);
  return app;
}
