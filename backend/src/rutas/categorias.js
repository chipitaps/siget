import { Router } from 'express';
import { anotar } from '../bitacora.js';
import { transaccion } from '../db.js';
import { texto } from '../validacion.js';

export function rutasCategorias(pool, administrador) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const { rows } = await pool.query('SELECT id, nombre FROM categorias ORDER BY nombre');
    res.json(rows);
  });

  rutas.post('/', administrador, async (req, res) => {
    const nombre = texto(req.body?.nombre, 'El nombre de la categoría', 3, 40);
    const categoria = await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query('INSERT INTO categorias (nombre) VALUES ($1) RETURNING id, nombre', [nombre]);
      await anotar(cliente, req, 'CATEGORIA_CREADA', nombre);
      return rows[0];
    });
    res.status(201).json(categoria);
  });

  return rutas;
}
