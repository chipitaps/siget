export class ErrorApp extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const erroresBaseDatos = {
  '23505': [409, 'Ya existe un registro con esos datos'],
  '23503': [400, 'El registro relacionado no existe'],
  '23514': [400, 'Los datos no cumplen las reglas del inventario'],
  '23001': [409, 'El historial no se puede modificar'],
};

const erroresPorRestriccion = {
  productos_codigo_uk: [409, 'Ya existe un producto con ese código'],
  usuarios_usuario_key: [409, 'Ese nombre de usuario ya está registrado'],
  categorias_nombre_key: [409, 'Esa categoría ya existe'],
  detalle_pendiente_uk: [409, 'El producto ya tiene una diferencia pendiente de resolver'],
};

export function manejarErrores(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ErrorApp) {
    res.status(error.estado).json({ error: error.message });
    return;
  }
  const conocido = erroresPorRestriccion[error.constraint] ?? erroresBaseDatos[error.code];
  if (conocido) {
    res.status(conocido[0]).json({ error: conocido[1] });
    return;
  }
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    res.status(error.status).json({ error: 'El cuerpo de la petición no es válido' });
    return;
  }
  console.error(`Error en ${req.method} ${req.path}: ${error.stack}`);
  res.status(500).json({ error: 'Error interno del servidor' });
}
