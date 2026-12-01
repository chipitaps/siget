import { readdir, readFile } from 'node:fs/promises';
import { registrarMovimiento } from '../src/inventario.js';
import { transaccion } from '../src/db.js';

const carpetaMigraciones = new URL('../../database/migrations/', import.meta.url);
const archivoCatalogo = new URL('../../database/seeds/catalogo.json', import.meta.url);

export async function migrar(pool) {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS migraciones (archivo text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())',
  );
  const archivos = (await readdir(carpetaMigraciones)).filter((a) => a.endsWith('.sql')).sort();
  const aplicadas = [];
  for (const archivo of archivos) {
    const { rowCount } = await pool.query('SELECT 1 FROM migraciones WHERE archivo = $1', [archivo]);
    if (rowCount) {
      continue;
    }
    const sql = await readFile(new URL(archivo, carpetaMigraciones), 'utf8');
    await transaccion(pool, async (cliente) => {
      await cliente.query(sql);
      await cliente.query('INSERT INTO migraciones (archivo) VALUES ($1)', [archivo]);
    });
    aplicadas.push(archivo);
  }
  return aplicadas;
}

export async function sembrar(pool, usuarioId, { soloAceptacion = false } = {}) {
  const catalogo = JSON.parse(await readFile(archivoCatalogo, 'utf8'));
  return transaccion(pool, async (cliente) => {
    const existentes = await cliente.query('SELECT count(*)::int AS total FROM productos');
    if (existentes.rows[0].total > 0) {
      return 0;
    }
    const categorias = new Map();
    for (const nombre of catalogo.categorias) {
      await cliente.query('INSERT INTO categorias (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING', [nombre]);
      const { rows } = await cliente.query('SELECT id FROM categorias WHERE nombre = $1', [nombre]);
      categorias.set(nombre, rows[0].id);
    }
    const productos = soloAceptacion ? catalogo.productos.slice(0, 5) : catalogo.productos;
    for (const [indice, fila] of productos.entries()) {
      const [codigo, nombre, categoria, medida, material, unidad, compra, venta, minimo, inicial] = fila;
      const { rows } = await cliente.query(
        `INSERT INTO productos
            (codigo, nombre, categoria_id, medida, material, unidad_medida, precio_compra, precio_venta, stock_minimo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [codigo, nombre, categorias.get(categoria), medida, material, unidad, compra, venta, minimo],
      );
      if (inicial > 0) {
        await registrarMovimiento(cliente, {
          productoId: rows[0].id,
          tipo: 'ENTRADA',
          cantidad: inicial,
          justificacion: indice < 5 ? 'Inventario inicial entregado por el propietario' : 'Carga inicial de datos de ejemplo',
          usuarioId,
        });
      }
    }
    return productos.length;
  });
}
