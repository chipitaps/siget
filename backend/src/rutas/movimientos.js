import { Router } from 'express';
import { anotar } from '../bitacora.js';
import { transaccion } from '../db.js';
import { ErrorApp } from '../errores.js';
import { registrarMovimiento } from '../inventario.js';
import { entero, identificador, opcion, texto } from '../validacion.js';

const porPagina = 25;

function fechaFiltro(valor, campo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || Number.isNaN(Date.parse(valor))) {
    throw new ErrorApp(400, `${campo} no es una fecha válida`);
  }
  return valor;
}

export function rutasMovimientos(pool) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const filtros = [];
    const valores = [];
    const agregar = (condicion, valor) => {
      valores.push(valor);
      filtros.push(condicion.replace('?', `$${valores.length}`));
    };
    if (req.query.producto) {
      agregar('m.producto_id = ?', identificador(req.query.producto, 'El producto'));
    }
    if (req.query.tipo) {
      agregar('m.tipo = ?', opcion(req.query.tipo, 'El tipo', ['ENTRADA', 'SALIDA', 'AJUSTE']));
    }
    if (req.query.desde) {
      agregar("m.fecha >= (?::date::timestamp AT TIME ZONE 'America/Bogota')", fechaFiltro(req.query.desde, 'La fecha inicial'));
    }
    if (req.query.hasta) {
      agregar("m.fecha < ((?::date + 1)::timestamp AT TIME ZONE 'America/Bogota')", fechaFiltro(req.query.hasta, 'La fecha final'));
    }
    const pagina = req.query.pagina ? identificador(req.query.pagina, 'La página') : 1;
    const donde = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
    const total = await pool.query(`SELECT count(*)::int AS total FROM movimientos m ${donde}`, valores);
    const { rows } = await pool.query(
      `SELECT m.id, m.tipo, m.cantidad, m.existencia_anterior, m.existencia_resultante, m.fecha, m.justificacion,
              p.id AS producto_id, p.codigo, p.nombre AS producto, u.nombre AS responsable, u.usuario,
              d.auditoria_id
         FROM movimientos m
         JOIN productos p ON p.id = m.producto_id
         JOIN usuarios u ON u.id = m.usuario_id
         LEFT JOIN auditoria_detalles d ON d.id = m.auditoria_detalle_id
        ${donde}
        ORDER BY m.id DESC
        LIMIT ${porPagina} OFFSET $${valores.length + 1}`,
      [...valores, (pagina - 1) * porPagina],
    );
    res.json({ movimientos: rows, total: total.rows[0].total, pagina, porPagina });
  });

  rutas.post('/', async (req, res) => {
    const productoId = identificador(req.body?.producto_id, 'El producto');
    const tipo = opcion(req.body?.tipo, 'El tipo', ['ENTRADA', 'SALIDA']);
    const cantidad = entero(req.body?.cantidad, 'La cantidad', 1);
    const justificacion = texto(req.body?.justificacion, 'La justificación', 5, 300);
    try {
      const movimiento = await transaccion(pool, async (cliente) => {
        const registrado = await registrarMovimiento(cliente, {
          productoId, tipo, cantidad, justificacion, usuarioId: req.usuario.id,
        });
        await anotar(cliente, req, `MOVIMIENTO_${tipo}`, `${registrado.codigo}: ${cantidad}`);
        return registrado;
      });
      res.status(201).json(movimiento);
    } catch (error) {
      if (error.estado === 409) {
        await anotar(pool, req, 'MOVIMIENTO_RECHAZADO', error.message);
      }
      throw error;
    }
  });

  return rutas;
}
