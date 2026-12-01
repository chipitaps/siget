import pg from 'pg';

export function crearPool(cadenaConexion) {
  const pool = new pg.Pool({
    connectionString: cadenaConexion,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
  pool.on('error', (error) => {
    console.error(`Conexión inactiva perdida con PostgreSQL: ${error.message}`);
  });
  return pool;
}

export async function transaccion(pool, trabajo) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}
