import { Router } from 'express';
import { anotar } from '../bitacora.js';
import { transaccion } from '../db.js';
import { ErrorApp } from '../errores.js';
import { booleano, identificador, opcion } from '../validacion.js';

export function rutasUsuarios(pool) {
  const rutas = Router();

  rutas.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.usuario, r.nombre AS rol, u.activo, u.creado_en
         FROM usuarios u JOIN roles r ON r.id = u.rol_id
        ORDER BY u.activo, u.nombre`,
    );
    res.json(rows);
  });

  rutas.patch('/:id', async (req, res) => {
    const id = identificador(req.params.id);
    const activo = booleano(req.body?.activo, 'El estado');
    const rol = opcion(req.body?.rol, 'El rol', ['ADMINISTRADOR', 'OPERADOR']);
    if (id === req.usuario.id) {
      throw new ErrorApp(409, 'No puedes cambiar tu propio rol ni desactivar tu cuenta');
    }
    await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        `UPDATE usuarios SET activo = $1, rol_id = (SELECT id FROM roles WHERE nombre = $2)
          WHERE id = $3 RETURNING usuario`,
        [activo, rol, id],
      );
      if (!rows[0]) {
        throw new ErrorApp(404, 'El usuario no existe');
      }
      await cliente.query('DELETE FROM sesiones WHERE usuario_id = $1', [id]);
      await anotar(cliente, req, 'USUARIO_ACTUALIZADO', `${rows[0].usuario}: ${rol}, ${activo ? 'activo' : 'inactivo'}`);
    });
    res.status(204).end();
  });

  return rutas;
}
