import { api } from '../api.js';
import { aviso, campo, dialogo, el, enviar, estado, momento, selector, tabla } from '../dom.js';
import { icono } from '../iconos.js';
import { instalacion } from '../instalacion.js';

export async function vistaUsuarios({ usuario, recargar }) {
  const usuarios = await api('/usuarios');
  const editar = (cuenta) => () => {
    const rol = selector({}, [['OPERADOR', 'Operador'], ['ADMINISTRADOR', 'Administrador']], cuenta.rol);
    const activo = selector({}, [['true', 'Activa'], ['false', 'Inactiva']], String(cuenta.activo));
    dialogo(`Cuenta ${cuenta.usuario}`, [campo('Rol', rol), campo('Estado', activo)], 'Guardar', async () => {
      await api(`/usuarios/${cuenta.id}`, { metodo: 'PATCH', cuerpo: { rol: rol.value, activo: activo.value === 'true' } });
      aviso('Cuenta actualizada');
      recargar();
    });
  };
  return [
    el('h1', {}, 'Usuarios'),
    tabla([
      { titulo: 'Nombre', clase: 'cabeza', celda: (u) => el('b', {}, u.nombre) },
      { titulo: 'Usuario', celda: (u) => u.usuario },
      { titulo: 'Rol', celda: (u) => (u.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Operador') },
      { titulo: 'Estado', celda: (u) => (u.activo ? estado('Activa', 'bueno') : estado('Inactiva', 'neutro')) },
      { titulo: 'Creada', celda: (u) => momento(u.creado_en) },
      {
        titulo: 'Gestión',
        celda: (u) => (u.id === usuario.id ? 'Tu cuenta' : el('button', { type: 'button', class: 'secundario', onclick: editar(u) }, 'Cambiar')),
      },
    ], usuarios, '', 'fichas'),
  ];
}

function accion(codigo) {
  const texto = codigo.replaceAll('_', ' ').toLowerCase();
  const tono = /DENEGADO|FALLIDO|RECHAZADO|INACTIVA/.test(codigo) ? 'malo' : /AJUSTE|CONTEO/.test(codigo) ? 'info' : 'neutro';
  return estado(texto[0].toUpperCase() + texto.slice(1), tono);
}

export async function vistaBitacora() {
  const eventos = await api('/bitacora');
  return [
    el('h1', {}, 'Bitácora de seguridad'),
    el('p', { class: 'nota' }, 'Últimos 100 eventos'),
    tabla([
      { titulo: 'Acción', clase: 'cabeza', celda: (e) => accion(e.accion) },
      { titulo: 'Usuario', celda: (e) => e.usuario ?? '—' },
      { titulo: 'Fecha y hora', celda: (e) => momento(e.fecha) },
      { titulo: 'Detalle', clase: 'ancho', celda: (e) => e.detalle },
      { titulo: 'IP', celda: (e) => e.ip ?? '—' },
    ], eventos, '', 'fichas'),
  ];
}

export async function vistaCuenta({ usuario, salir }) {
  const actual = el('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const nueva = el('input', { type: 'password', required: true, minlength: 10, maxlength: 128, autocomplete: 'new-password' });
  const formulario = el('form', { class: 'bloque estrecho' },
    el('h2', {}, 'Cambiar contraseña'),
    campo('Contraseña actual', actual),
    campo('Contraseña nueva', nueva, 'Mínimo 10 caracteres, con letras y números'),
    el('p', { class: 'error', role: 'alert' }),
    el('button', { type: 'submit' }, 'Cambiar'));
  enviar(formulario, async () => {
    await api('/auth/clave', { metodo: 'POST', cuerpo: { actual: actual.value, nueva: nueva.value } });
    formulario.reset();
    aviso('Contraseña actualizada');
  });

  const instalar = el('button', {
    type: 'button', class: 'secundario', hidden: !instalacion.disponible(), onclick: () => instalacion.pedir(),
  }, 'Instalar aplicación');

  return [
    el('h1', {}, usuario.nombre),
    el('p', { class: 'nota' }, `${usuario.usuario} · ${usuario.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Operador'}`),
    usuario.rol === 'ADMINISTRADOR' && el('p', { class: 'acciones' },
      el('a', { class: 'boton secundario', href: '#/usuarios' }, 'Usuarios'),
      el('a', { class: 'boton secundario', href: '#/bitacora' }, 'Bitácora')),
    el('p', { class: 'acciones' },
      instalar,
      el('button', { type: 'button', onclick: salir }, icono('salir'), 'Cerrar sesión')),
    formulario,
  ];
}
