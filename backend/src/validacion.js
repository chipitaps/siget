import { ErrorApp } from './errores.js';

export function texto(valor, campo, minimo, maximo) {
  if (typeof valor !== 'string') {
    throw new ErrorApp(400, `${campo} es obligatorio`);
  }
  const limpio = valor.trim();
  if (limpio.length < minimo || limpio.length > maximo) {
    throw new ErrorApp(400, `${campo} debe tener entre ${minimo} y ${maximo} caracteres`);
  }
  return limpio;
}

export function entero(valor, campo, minimo, maximo = 1000000) {
  if (typeof valor !== 'number' || !Number.isInteger(valor)) {
    throw new ErrorApp(400, `${campo} debe ser un número entero`);
  }
  if (valor < minimo || valor > maximo) {
    throw new ErrorApp(400, `${campo} debe estar entre ${minimo} y ${maximo}`);
  }
  return valor;
}

export function dinero(valor, campo) {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 9999999999) {
    throw new ErrorApp(400, `${campo} debe ser un valor positivo`);
  }
  return Math.round(valor * 100) / 100;
}

export function opcion(valor, campo, permitidos) {
  if (!permitidos.includes(valor)) {
    throw new ErrorApp(400, `${campo} debe ser uno de: ${permitidos.join(', ')}`);
  }
  return valor;
}

export function booleano(valor, campo) {
  if (typeof valor !== 'boolean') {
    throw new ErrorApp(400, `${campo} debe ser verdadero o falso`);
  }
  return valor;
}

export function identificador(valor, campo = 'El identificador') {
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1 || numero > 2147483647) {
    throw new ErrorApp(400, `${campo} no es válido`);
  }
  return numero;
}

export function nombreUsuario(valor) {
  const limpio = texto(valor, 'El usuario', 3, 30).toLowerCase();
  if (!/^[a-z0-9._-]+$/.test(limpio)) {
    throw new ErrorApp(400, 'El usuario solo admite letras sin tilde, números, punto, guion y guion bajo');
  }
  return limpio;
}

export function claveNueva(valor) {
  if (typeof valor !== 'string' || valor.length < 10 || valor.length > 128) {
    throw new ErrorApp(400, 'La contraseña debe tener entre 10 y 128 caracteres');
  }
  if (!/[a-zA-Z]/.test(valor) || !/\d/.test(valor)) {
    throw new ErrorApp(400, 'La contraseña debe combinar letras y números');
  }
  return valor;
}
