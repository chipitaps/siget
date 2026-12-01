import { api } from '../api.js';
import { aviso, campo, el, enviar } from '../dom.js';

export function vistaAcceso(alIngresar, modo = 'ingreso') {
  const registro = modo === 'registro';
  const nombre = el('input', { required: true, minlength: 3, maxlength: 80, autocomplete: 'name' });
  const usuario = el('input', {
    required: true, minlength: 3, maxlength: 30, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false',
  });
  const clave = el('input', {
    type: 'password', required: true, maxlength: 128, minlength: registro ? 10 : undefined,
    autocomplete: registro ? 'new-password' : 'current-password',
  });

  const formulario = el('form', {},
    registro && campo('Nombre completo', nombre),
    campo('Usuario', usuario),
    campo('Contraseña', clave, registro && 'Mínimo 10 caracteres, con letras y números'),
    el('p', { class: 'error', role: 'alert' }),
    el('button', { type: 'submit' }, registro ? 'Crear cuenta' : 'Ingresar'));

  enviar(formulario, async () => {
    if (registro) {
      const respuesta = await api('/auth/registro', {
        metodo: 'POST', cuerpo: { nombre: nombre.value, usuario: usuario.value, clave: clave.value },
      });
      aviso(respuesta.mensaje);
      location.hash = '#/ingreso';
      return;
    }
    alIngresar(await api('/auth/login', { metodo: 'POST', cuerpo: { usuario: usuario.value, clave: clave.value } }));
  });

  return el('section', { class: 'acceso' },
    el('div', { class: 'identidad' },
      el('img', { src: '/iconos/icono.svg', alt: '', width: 56, height: 56 }),
      el('h1', {}, 'SIGET'),
      el('p', {}, 'Tornillería El Tornillo Maestro')),
    formulario,
    el('p', { class: 'cambio' },
      registro
        ? el('a', { href: '#/ingreso' }, 'Ya tengo cuenta')
        : el('a', { href: '#/registro' }, 'Registrar un usuario')));
}
