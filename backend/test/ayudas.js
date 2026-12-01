import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { migrar, sembrar } from '../scripts/lib.js';
import { crearApp } from '../src/app.js';
import { crearPool } from '../src/db.js';
import { cifrarClave } from '../src/seguridad.js';

const urlAdmin = process.env.PRUEBAS_ADMIN;
const urlApp = process.env.PRUEBAS_APP;

export const claves = {
  admin: `Adm1-${randomBytes(9).toString('hex')}`,
  operador: `Ope1-${randomBytes(9).toString('hex')}`,
};

const configuracion = { horasSesion: 1, cookieSegura: false, registrarPeticiones: false };

export async function prepararBase(opciones) {
  if (!urlAdmin || !urlApp) {
    throw new Error('Define PRUEBAS_ADMIN y PRUEBAS_APP con la base de datos de pruebas');
  }
  for (const url of [urlAdmin, urlApp]) {
    if (!new URL(url).pathname.endsWith('_pruebas')) {
      throw new Error('Las pruebas borran la base: su nombre debe terminar en _pruebas');
    }
  }
  const admin = crearPool(urlAdmin);
  await admin.query('DROP SCHEMA IF EXISTS public CASCADE');
  await admin.query('CREATE SCHEMA public');
  await migrar(admin);
  const usuarios = [
    ['Administradora de Pruebas', 'admin', claves.admin, 1],
    ['Operador de Pruebas', 'operador', claves.operador, 2],
  ];
  for (const [nombre, usuario, clave, rol] of usuarios) {
    await admin.query(
      'INSERT INTO usuarios (nombre, usuario, clave_hash, rol_id, activo) VALUES ($1, $2, $3, $4, true)',
      [nombre, usuario, await cifrarClave(clave), rol],
    );
  }
  await sembrar(admin, 1, opciones);
  return admin;
}

export async function levantar() {
  const pool = crearPool(urlApp);
  const servidor = crearApp(pool, configuracion).listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const base = `http://127.0.0.1:${servidor.address().port}`;
  return {
    base,
    pool,
    async cerrar() {
      servidor.closeAllConnections();
      await new Promise((resolver) => servidor.close(resolver));
      await pool.end();
    },
  };
}

export class Navegador {
  constructor(base) {
    this.base = base;
    this.cookie = '';
  }

  async pedir(metodo, ruta, cuerpo, cabeceras = {}) {
    const respuesta = await fetch(`${this.base}/api${ruta}`, {
      method: metodo,
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'siget',
        cookie: this.cookie,
        ...cabeceras,
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const galleta = respuesta.headers.get('set-cookie');
    if (galleta) {
      this.cookie = galleta.split(';')[0];
    }
    const texto = await respuesta.text();
    return { estado: respuesta.status, datos: texto ? JSON.parse(texto) : null, cabeceras: respuesta.headers };
  }

  async entrar(usuario, clave) {
    return this.pedir('POST', '/auth/login', { usuario, clave });
  }
}

export async function productoPorCodigo(navegador, codigo) {
  const { datos } = await navegador.pedir('GET', `/productos?q=${codigo}`);
  return datos.find((p) => p.codigo === codigo);
}
