import { crearPool } from '../src/db.js';
import { migrar } from './lib.js';

const cadena = process.env.DATABASE_URL_MIGRACION ?? process.env.DATABASE_URL;
if (!cadena) {
  console.error('Define DATABASE_URL_MIGRACION o DATABASE_URL');
  process.exit(1);
}

const pool = crearPool(cadena);
try {
  const aplicadas = await migrar(pool);
  console.log(aplicadas.length ? `Migraciones aplicadas: ${aplicadas.join(', ')}` : 'La base de datos ya está al día');
} catch (error) {
  console.error(`Error al migrar: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
