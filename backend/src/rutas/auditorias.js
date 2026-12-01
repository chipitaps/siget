import { Router } from 'express';
import { anotar } from '../bitacora.js';
import { transaccion } from '../db.js';
import { ErrorApp } from '../errores.js';
import { bloquearProducto, registrarMovimiento } from '../inventario.js';
import { entero, identificador, texto } from '../validacion.js';

function leerDetalles(valor) {
  if (!Array.isArray(valor) || valor.length < 1 || valor.length > 200) {
    throw new ErrorApp(400, 'El conteo debe incluir entre 1 y 200 productos');
  }
  const detalles = valor.map((detalle) => ({
    productoId: identificador(detalle?.producto_id, 'El producto'),
    contada: entero(detalle?.cantidad_contada, 'La cantidad contada', 0),
    nota: typeof detalle?.nota === 'string' ? detalle.nota.trim().slice(0, 300) : '',
  }));
  if (new Set(detalles.map((d) => d.productoId)).size !== detalles.length) {
    throw new ErrorApp(400, 'Hay productos repetidos en el conteo');
  }
  return detalles.sort((a, b) => a.productoId - b.productoId);
}

async function tomarPendiente(cliente, detalleId) {
  const { rows } = await cliente.query(
    `SELECT id, producto_id, diferencia, estado, auditoria_id
       FROM auditoria_detalles WHERE id = $1`,
    [detalleId],
  );
  if (!rows[0]) {
    throw new ErrorApp(404, 'La diferencia no existe');
  }
  await bloquearProducto(cliente, rows[0].producto_id);
  const actual = await cliente.query('SELECT estado FROM auditoria_detalles WHERE id = $1', [detalleId]);
  if (actual.rows[0].estado !== 'PENDIENTE') {
    throw new ErrorApp(409, 'La diferencia ya fue resuelta o el conteo no tiene diferencia');
  }
  return rows[0];
}

async function resolver(cliente, detalleId, estado, usuarioId, motivo) {
  await cliente.query(
    `UPDATE auditoria_detalles
        SET estado = $1, resuelta_por = $2, resuelta_en = now(), motivo_resolucion = $3
      WHERE id = $4`,
    [estado, usuarioId, motivo, detalleId],
  );
}

export function rutasAuditorias(pool, administrador) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT a.id, a.creada_en, a.observaciones, u.nombre AS responsable,
              count(d.id)::int AS productos,
              count(d.id) FILTER (WHERE d.diferencia <> 0)::int AS diferencias,
              count(d.id) FILTER (WHERE d.estado = 'PENDIENTE')::int AS pendientes
         FROM auditorias a
         JOIN usuarios u ON u.id = a.creada_por
         JOIN auditoria_detalles d ON d.auditoria_id = a.id
        GROUP BY a.id, u.nombre
        ORDER BY a.id DESC`,
    );
    res.json(rows);
  });

  rutas.get('/:id', async (req, res) => {
    const id = identificador(req.params.id);
    const cabecera = await pool.query(
      `SELECT a.id, a.creada_en, a.observaciones, u.nombre AS responsable
         FROM auditorias a JOIN usuarios u ON u.id = a.creada_por WHERE a.id = $1`,
      [id],
    );
    if (!cabecera.rows[0]) {
      throw new ErrorApp(404, 'La auditoría no existe');
    }
    const detalles = await pool.query(
      `SELECT d.id, d.producto_id, p.codigo, p.nombre AS producto, d.existencia_sistema, d.cantidad_contada,
              d.diferencia, d.nota, d.estado, d.resuelta_en, d.motivo_resolucion, u.nombre AS resuelta_por,
              p.existencia AS existencia_actual
         FROM auditoria_detalles d
         JOIN productos p ON p.id = d.producto_id
         LEFT JOIN usuarios u ON u.id = d.resuelta_por
        WHERE d.auditoria_id = $1
        ORDER BY p.codigo`,
      [id],
    );
    res.json({ ...cabecera.rows[0], detalles: detalles.rows });
  });

  rutas.post('/', async (req, res) => {
    const observaciones = texto(req.body?.observaciones, 'La observación', 5, 300);
    const detalles = leerDetalles(req.body?.detalles);
    const resultado = await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        'INSERT INTO auditorias (creada_por, observaciones) VALUES ($1, $2) RETURNING id',
        [req.usuario.id, observaciones],
      );
      const auditoriaId = rows[0].id;
      const comparacion = [];
      for (const detalle of detalles) {
        const producto = await bloquearProducto(cliente, detalle.productoId);
        const diferencia = detalle.contada - producto.existencia;
        if (diferencia !== 0 && detalle.nota.length < 5) {
          throw new ErrorApp(400, `Documenta la diferencia de ${producto.codigo} (${diferencia}) con una nota de al menos 5 caracteres`);
        }
        await cliente.query(
          `INSERT INTO auditoria_detalles
              (auditoria_id, producto_id, existencia_sistema, cantidad_contada, nota, estado)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [auditoriaId, detalle.productoId, producto.existencia, detalle.contada, detalle.nota || null,
            diferencia === 0 ? 'SIN_DIFERENCIA' : 'PENDIENTE'],
        );
        comparacion.push({ codigo: producto.codigo, sistema: producto.existencia, contada: detalle.contada, diferencia });
      }
      const resumen = comparacion.map((c) => `${c.codigo} ${c.diferencia}`).join(', ');
      await anotar(cliente, req, 'CONTEO_REGISTRADO', `Auditoría ${auditoriaId}: ${resumen}`);
      return { id: auditoriaId, detalles: comparacion };
    });
    res.status(201).json(resultado);
  });

  rutas.post('/detalles/:id/ajustar', administrador, async (req, res) => {
    const detalleId = identificador(req.params.id);
    const motivo = texto(req.body?.motivo, 'El motivo', 5, 300);
    const movimiento = await transaccion(pool, async (cliente) => {
      const detalle = await tomarPendiente(cliente, detalleId);
      await resolver(cliente, detalleId, 'AJUSTADA', req.usuario.id, motivo);
      const registrado = await registrarMovimiento(cliente, {
        productoId: detalle.producto_id,
        tipo: 'AJUSTE',
        cantidad: Math.abs(detalle.diferencia),
        sentido: Math.sign(detalle.diferencia),
        justificacion: motivo,
        usuarioId: req.usuario.id,
        detalleId,
      });
      await anotar(cliente, req, 'AJUSTE_AUTORIZADO', `Auditoría ${detalle.auditoria_id}, ${registrado.codigo}: ${detalle.diferencia}`);
      return registrado;
    });
    res.status(201).json(movimiento);
  });

  rutas.post('/detalles/:id/rechazar', administrador, async (req, res) => {
    const detalleId = identificador(req.params.id);
    const motivo = texto(req.body?.motivo, 'El motivo', 5, 300);
    await transaccion(pool, async (cliente) => {
      const detalle = await tomarPendiente(cliente, detalleId);
      await resolver(cliente, detalleId, 'RECHAZADA', req.usuario.id, motivo);
      await anotar(cliente, req, 'AJUSTE_RECHAZADO', `Auditoría ${detalle.auditoria_id}, detalle ${detalleId}`);
    });
    res.status(204).end();
  });

  return rutas;
}
