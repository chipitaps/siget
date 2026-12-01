import { randomInt } from 'node:crypto';
import { parseArgs } from 'node:util';
import { crearPool } from '../src/db.js';
import { cifrarClave } from '../src/seguridad.js';
import { claveNueva, nombreUsuario, opcion, texto } from '../src/validacion.js';

function generarClave() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  const numeros = '23456789';
  const todos = letras + numeros;
  const caracteres = [letras[randomInt(letras.length)], numeros[randomInt(numeros.length)]];
  while (caracteres.length < 14) {
    caracteres.push(todos[randomInt(todos.length)]);
  }
  return caracteres.join('');
}

const { values } = parseArgs({
  options: {
    usuario: { type: 'string' },
    nombre: { type: 'string' },
    rol: { type: 'string', default: 'OPERADOR' },
  },
});

if (!values.usuario || !values.nombre || !process.env.DATABASE_URL) {
  console.error('Uso: DATABASE_URL=... npm run usuario -- --usuario ana --nombre "Ana Ruiz" --rol ADMINISTRADOR');
  process.exit(1);
}

const pool = crearPool(process.env.DATABASE_URL);
try {
  const usuario = nombreUsuario(values.usuario);
  const nombre = texto(values.nombre, 'El nombre', 3, 80);
  const rol = opcion(values.rol.toUpperCase(), 'El rol', ['ADMINISTRADOR', 'OPERADOR']);
  const clave = process.env.SIGET_CLAVE ? claveNueva(process.env.SIGET_CLAVE) : generarClave();
  await pool.query(
    `INSERT INTO usuarios (nombre, usuario, clave_hash, rol_id, activo)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE nombre = $4), true)
     ON CONFLICT (usuario) DO UPDATE
        SET nombre = excluded.nombre, clave_hash = excluded.clave_hash, rol_id = excluded.rol_id, activo = true`,
    [nombre, usuario, await cifrarClave(clave), rol],
  );
  await pool.query('DELETE FROM sesiones WHERE usuario_id = (SELECT id FROM usuarios WHERE usuario = $1)', [usuario]);
  console.log(`Usuario ${usuario} (${rol}) listo.`);
  if (!process.env.SIGET_CLAVE) {
    console.log(`Contraseña generada: ${clave}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
