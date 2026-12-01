import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derivar = promisify(scrypt);
const parametros = { N: 65536, r: 8, p: 2, maxmem: 128 * 1024 * 1024 };
const largoClave = 64;

export async function cifrarClave(clave) {
  const sal = randomBytes(16);
  const derivada = await derivar(clave, sal, largoClave, parametros);
  return ['scrypt', parametros.N, parametros.r, parametros.p, sal.toString('base64'), derivada.toString('base64')].join('$');
}

export async function verificarClave(clave, almacenada) {
  const [algoritmo, N, r, p, sal, esperada] = almacenada.split('$');
  if (algoritmo !== 'scrypt') {
    return false;
  }
  const referencia = Buffer.from(esperada, 'base64');
  const derivada = await derivar(clave, Buffer.from(sal, 'base64'), referencia.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: parametros.maxmem,
  });
  return timingSafeEqual(derivada, referencia);
}

export function nuevoToken() {
  return randomBytes(32).toString('base64url');
}

export function huellaToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
