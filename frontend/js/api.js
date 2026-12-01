export class ErrorApi extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const banda = () => document.querySelector('#sin-conexion');

export async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'siget' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    banda().hidden = false;
    throw new ErrorApi(0, 'No hay conexión con el servidor');
  }
  if ([502, 504].includes(respuesta.status)) {
    location.replace('/502.html');
    throw new ErrorApi(respuesta.status, 'El servidor de SIGET no está respondiendo');
  }
  banda().hidden = respuesta.status !== 503;
  const datos = respuesta.status === 204 ? null : await respuesta.json().catch(() => null);
  if (respuesta.ok) {
    return datos;
  }
  if (respuesta.status === 401 && ruta !== '/auth/login' && ruta !== '/auth/yo') {
    window.dispatchEvent(new CustomEvent('sesion-vencida'));
  }
  const porDefecto = respuesta.status === 429
    ? 'Demasiados intentos. Espera un minuto.'
    : 'El servidor no pudo completar la petición';
  throw new ErrorApi(respuesta.status, datos?.error ?? porDefecto);
}
