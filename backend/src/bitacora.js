export async function anotar(conexion, req, accion, detalle = '', usuarioId = req.usuario?.id ?? null) {
  await conexion.query(
    'INSERT INTO bitacora (usuario_id, accion, detalle, ip) VALUES ($1, $2, $3, $4)',
    [usuarioId, accion, detalle.slice(0, 300), req.ip ?? null],
  );
}
