import { parseArgs } from 'node:util';
import { crearPool } from '../src/db.js';
import { sembrar } from './lib.js';

const { values } = parseArgs({
  options: {
    usuario: { type: 'string', default: 'admin' },
    'solo-aceptacion': { type: 'boolean', default: false },
  },
});

if (!process.env.DATABASE_URL) {
  console.error('Falta la variable de entorno DATABASE_URL');
  process.exit(1);
}

const pool = crearPool(process.env.DATABASE_URL);
try {
  const { rows } = await pool.query(
    `SELECT u.id FROM usuarios u JOIN roles r ON r.id = u.rol_id
      WHERE u.usuario = $1 AND r.nombre = 'ADMINISTRADOR'`,
    [values.usuario],
  );
  if (!rows[0]) {
    throw new Error(`No existe el administrador "${values.usuario}". Créalo primero con npm run usuario`);
  }
  const total = await sembrar(pool, rows[0].id, { soloAceptacion: values['solo-aceptacion'] });
  console.log(total ? `Se cargaron ${total} referencias con su inventario inicial` : 'Ya hay productos: no se cargó nada');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
