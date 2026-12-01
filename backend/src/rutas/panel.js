import { Router } from 'express';

export function rutasPanel(pool) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const indicadores = await pool.query(
      `SELECT
          (SELECT count(*) FROM productos WHERE activo)::int AS referencias,
          (SELECT coalesce(sum(existencia), 0) FROM productos WHERE activo)::int AS unidades,
          (SELECT count(*) FROM productos WHERE activo AND existencia = 0)::int AS agotados,
          (SELECT count(*) FROM productos WHERE activo AND existencia > 0 AND existencia <= stock_minimo)::int AS bajos,
          (SELECT count(*) FROM movimientos)::int AS movimientos,
          (SELECT count(*) FROM auditoria_detalles WHERE diferencia <> 0)::int AS diferencias,
          (SELECT count(*) FROM auditoria_detalles WHERE estado = 'PENDIENTE')::int AS diferencias_pendientes`,
    );
    const alertas = await pool.query(
      `SELECT id, codigo, nombre, existencia, stock_minimo
         FROM productos
        WHERE activo AND existencia <= stock_minimo
        ORDER BY existencia, codigo`,
    );
    const recientes = await pool.query(
      `SELECT m.id, m.tipo, m.cantidad, m.existencia_resultante, m.fecha, p.codigo, u.nombre AS responsable
         FROM movimientos m
         JOIN productos p ON p.id = m.producto_id
         JOIN usuarios u ON u.id = m.usuario_id
        ORDER BY m.id DESC LIMIT 8`,
    );
    res.json({ indicadores: indicadores.rows[0], alertas: alertas.rows, recientes: recientes.rows });
  });

  return rutas;
}
