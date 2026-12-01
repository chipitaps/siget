import { Router } from 'express';
import { anotar } from '../bitacora.js';
import { transaccion } from '../db.js';
import { ErrorApp } from '../errores.js';
import { booleano, dinero, entero, identificador, opcion, texto } from '../validacion.js';

const consultaBase = `
  SELECT p.id, p.codigo, p.nombre, p.categoria_id, c.nombre AS categoria, p.medida, p.material,
         p.unidad_medida, p.precio_compra::float8 AS precio_compra, p.precio_venta::float8 AS precio_venta,
         p.stock_minimo, p.existencia, p.activo,
         CASE WHEN p.existencia = 0 THEN 'AGOTADO'
              WHEN p.existencia <= p.stock_minimo THEN 'BAJO'
              ELSE 'DISPONIBLE' END AS nivel
    FROM productos p JOIN categorias c ON c.id = p.categoria_id`;

function leerProducto(cuerpo) {
  const codigo = texto(cuerpo?.codigo, 'El código', 3, 20).toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(codigo)) {
    throw new ErrorApp(400, 'El código solo admite letras, números y guion');
  }
  return [
    codigo,
    texto(cuerpo.nombre, 'El nombre', 3, 100),
    identificador(cuerpo.categoria_id, 'La categoría'),
    texto(cuerpo.medida, 'La medida', 1, 40),
    texto(cuerpo.material, 'El material', 2, 40),
    opcion(cuerpo.unidad_medida, 'La unidad de medida', ['UNIDAD', 'CAJA', 'PAQUETE']),
    dinero(cuerpo.precio_compra, 'El precio de compra'),
    dinero(cuerpo.precio_venta, 'El precio de venta'),
    entero(cuerpo.stock_minimo, 'El stock mínimo', 0),
  ];
}

export function rutasProductos(pool, administrador) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const filtros = [];
    const valores = [];
    const busqueda = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    if (busqueda) {
      valores.push(`%${busqueda.replace(/[\\%_]/g, '\\$&')}%`);
      const n = valores.length;
      filtros.push(`(p.codigo ILIKE $${n} OR p.nombre ILIKE $${n} OR p.medida ILIKE $${n} OR p.material ILIKE $${n})`);
    }
    if (req.query.categoria) {
      valores.push(identificador(req.query.categoria, 'La categoría'));
      filtros.push(`p.categoria_id = $${valores.length}`);
    }
    if (req.query.estado === 'activos') {
      filtros.push('p.activo');
    } else if (req.query.estado === 'inactivos') {
      filtros.push('NOT p.activo');
    }
    if (req.query.nivel === 'agotado') {
      filtros.push('p.existencia = 0');
    } else if (req.query.nivel === 'bajo') {
      filtros.push('p.existencia > 0 AND p.existencia <= p.stock_minimo');
    }
    const donde = filtros.length ? ` WHERE ${filtros.join(' AND ')}` : '';
    const { rows } = await pool.query(`${consultaBase}${donde} ORDER BY p.codigo`, valores);
    res.json(rows);
  });

  rutas.get('/:id', async (req, res) => {
    const { rows } = await pool.query(`${consultaBase} WHERE p.id = $1`, [identificador(req.params.id)]);
    if (!rows[0]) {
      throw new ErrorApp(404, 'El producto no existe');
    }
    res.json(rows[0]);
  });

  rutas.post('/', administrador, async (req, res) => {
    const datos = leerProducto(req.body);
    const id = await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        `INSERT INTO productos
            (codigo, nombre, categoria_id, medida, material, unidad_medida, precio_compra, precio_venta, stock_minimo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        datos,
      );
      await anotar(cliente, req, 'PRODUCTO_CREADO', datos[0]);
      return rows[0].id;
    });
    res.status(201).json({ id });
  });

  rutas.put('/:id', administrador, async (req, res) => {
    const id = identificador(req.params.id);
    const datos = leerProducto(req.body);
    await transaccion(pool, async (cliente) => {
      const { rowCount } = await cliente.query(
        `UPDATE productos SET codigo = $1, nombre = $2, categoria_id = $3, medida = $4, material = $5,
                unidad_medida = $6, precio_compra = $7, precio_venta = $8, stock_minimo = $9, actualizado_en = now()
          WHERE id = $10`,
        [...datos, id],
      );
      if (!rowCount) {
        throw new ErrorApp(404, 'El producto no existe');
      }
      await anotar(cliente, req, 'PRODUCTO_ACTUALIZADO', datos[0]);
    });
    res.status(204).end();
  });

  rutas.patch('/:id/estado', administrador, async (req, res) => {
    const id = identificador(req.params.id);
    const activo = booleano(req.body?.activo, 'El estado');
    await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        'UPDATE productos SET activo = $1, actualizado_en = now() WHERE id = $2 RETURNING codigo',
        [activo, id],
      );
      if (!rows[0]) {
        throw new ErrorApp(404, 'El producto no existe');
      }
      await anotar(cliente, req, activo ? 'PRODUCTO_ACTIVADO' : 'PRODUCTO_DESACTIVADO', rows[0].codigo);
    });
    res.status(204).end();
  });

  return rutas;
}
