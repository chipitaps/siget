import { Router } from 'express';

export function rutasBitacora(pool) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT b.id, b.fecha, b.accion, b.detalle, b.ip, u.usuario
         FROM bitacora b LEFT JOIN usuarios u ON u.id = b.usuario_id
        ORDER BY b.id DESC LIMIT 100`,
    );
    res.json(rows);
  });

  return rutas;
}
