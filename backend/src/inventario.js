import { ErrorApp } from './errores.js';

export async function bloquearProducto(cliente, productoId) {
  const { rows } = await cliente.query(
    'SELECT id, codigo, nombre, existencia, activo FROM productos WHERE id = $1 FOR UPDATE',
    [productoId],
  );
  if (!rows[0]) {
    throw new ErrorApp(404, 'El producto no existe');
  }
  return rows[0];
}

export function calcularExistencia(actual, tipo, cantidad, sentido = 1) {
  if (tipo === 'ENTRADA') {
    return actual + cantidad;
  }
  if (tipo === 'SALIDA') {
    return actual - cantidad;
  }
  return actual + sentido * cantidad;
}

export async function registrarMovimiento(cliente, datos) {
  const { productoId, tipo, cantidad, justificacion, usuarioId, sentido = 1, detalleId = null } = datos;
  const producto = await bloquearProducto(cliente, productoId);
  if (!producto.activo) {
    throw new ErrorApp(409, `El producto ${producto.codigo} está inactivo`);
  }
  const resultante = calcularExistencia(producto.existencia, tipo, cantidad, sentido);
  if (resultante < 0) {
    throw new ErrorApp(409, `Existencias insuficientes: ${producto.codigo} tiene ${producto.existencia} y se intentan retirar ${cantidad}`);
  }
  const { rows } = await cliente.query(
    `INSERT INTO movimientos
        (producto_id, tipo, cantidad, existencia_anterior, existencia_resultante, usuario_id, justificacion, auditoria_detalle_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, tipo, cantidad, existencia_anterior, existencia_resultante, fecha`,
    [productoId, tipo, cantidad, producto.existencia, resultante, usuarioId, justificacion, detalleId],
  );
  await cliente.query(
    'UPDATE productos SET existencia = $1, actualizado_en = now() WHERE id = $2',
    [resultante, productoId],
  );
  return { ...rows[0], codigo: producto.codigo };
}
