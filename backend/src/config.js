function numero(nombre, porDefecto) {
  const valor = Number(process.env[nombre] ?? porDefecto);
  if (!Number.isInteger(valor) || valor < 0) {
    throw new Error(`La variable ${nombre} debe ser un número entero positivo`);
  }
  return valor;
}

export function leerConfiguracion() {
  if (!process.env.DATABASE_URL) {
    throw new Error('Falta la variable de entorno DATABASE_URL');
  }
  return {
    baseDatos: process.env.DATABASE_URL,
    host: process.env.HOST ?? '127.0.0.1',
    puerto: numero('PUERTO', 3100),
    horasSesion: numero('SESION_HORAS', 8),
    cookieSegura: process.env.COOKIE_SEGURA !== 'false',
    registrarPeticiones: process.env.REGISTRAR_PETICIONES !== 'false',
  };
}
