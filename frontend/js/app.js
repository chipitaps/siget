import { api } from './api.js';
import { aviso, el } from './dom.js';
import { icono } from './iconos.js';
import './instalacion.js';
import { vistaAcceso } from './vistas/acceso.js';
import { vistaBitacora, vistaCuenta, vistaUsuarios } from './vistas/administracion.js';
import { vistaAuditoria, vistaAuditorias, vistaNuevoConteo } from './vistas/auditorias.js';
import { vistaMovimientos } from './vistas/movimientos.js';
import { vistaPanel } from './vistas/panel.js';
import { vistaProducto, vistaProductos } from './vistas/productos.js';

const contenido = document.querySelector('#contenido');
const barra = document.querySelector('#barra');
let usuario = null;
let turno = 0;

const rutas = [
  [/^panel$/, vistaPanel, 'panel'],
  [/^productos$/, vistaProductos, 'productos'],
  [/^productos\/(\d+)$/, vistaProducto, 'productos'],
  [/^movimientos$/, vistaMovimientos, 'movimientos'],
  [/^auditorias$/, vistaAuditorias, 'auditorias'],
  [/^auditorias\/nueva$/, vistaNuevoConteo, 'auditorias'],
  [/^auditorias\/(\d+)$/, vistaAuditoria, 'auditorias'],
  [/^usuarios$/, vistaUsuarios, 'usuarios'],
  [/^bitacora$/, vistaBitacora, 'bitacora'],
  [/^cuenta$/, vistaCuenta, 'cuenta'],
];

function pintarMenu(activa) {
  const enlaces = [
    ['panel', 'Panel'], ['productos', 'Productos'], ['movimientos', 'Movimientos'], ['auditorias', 'Auditoría'],
  ];
  if (usuario.rol === 'ADMINISTRADOR') {
    enlaces.push(['usuarios', 'Usuarios'], ['bitacora', 'Bitácora']);
  }
  enlaces.push(['cuenta', 'Cuenta']);
  document.querySelector('#menu').replaceChildren(...enlaces.map(([ruta, titulo]) =>
    el('a', { href: `#/${ruta}`, class: `m-${ruta}`, 'aria-current': ruta === activa ? 'page' : undefined },
      icono(ruta), el('span', {}, titulo))));
  document.querySelector('#sesion').replaceChildren(
    el('b', {}, usuario.nombre),
    el('small', {}, usuario.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Operador'));
}

async function salir() {
  try {
    await api('/auth/logout', { metodo: 'POST' });
  } catch (error) {
    if (error.estado !== 401) {
      aviso(error.message, 'malo');
      return;
    }
  }
  usuario = null;
  location.hash = '#/ingreso';
}

function ingresar(cuenta) {
  usuario = cuenta;
  location.hash = '#/panel';
}

async function mostrar() {
  const actual = ++turno;
  const [camino, consulta = ''] = location.hash.replace(/^#\/?/, '').split('?');
  document.querySelectorAll('dialog').forEach((d) => d.remove());

  document.body.classList.toggle('dentro', Boolean(usuario));
  if (!usuario) {
    barra.hidden = true;
    contenido.replaceChildren(vistaAcceso(ingresar, camino === 'registro' ? 'registro' : 'ingreso'));
    return;
  }

  const ruta = rutas.find(([patron]) => patron.test(camino));
  if (!ruta) {
    location.hash = '#/panel';
    return;
  }
  const [patron, vista, seccion] = ruta;
  barra.hidden = false;
  pintarMenu(seccion);
  try {
    const nodos = await vista({
      usuario,
      salir,
      recargar: mostrar,
      id: camino.match(patron)[1],
      parametros: new URLSearchParams(consulta),
    });
    if (actual === turno) {
      contenido.replaceChildren(...[nodos].flat().filter(Boolean));
    }
  } catch (error) {
    if (actual === turno && usuario) {
      contenido.replaceChildren(
        el('h1', {}, error.estado === 403 ? 'Acceso restringido' : 'No se pudo cargar'),
        el('p', { class: 'error' }, error.message),
        el('button', { type: 'button', onclick: mostrar }, 'Reintentar'));
    }
  }
}

window.addEventListener('hashchange', () => {
  mostrar();
  contenido.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

window.addEventListener('sesion-vencida', () => {
  if (usuario) {
    usuario = null;
    aviso('Tu sesión terminó. Ingresa de nuevo.', 'malo');
    location.hash = '#/ingreso';
  }
});

window.addEventListener('offline', () => { document.querySelector('#sin-conexion').hidden = false; });
window.addEventListener('online', () => {
  document.querySelector('#sin-conexion').hidden = true;
  iniciar();
});

async function iniciar() {
  try {
    usuario = await api('/auth/yo');
  } catch (error) {
    usuario = null;
    if (error.estado !== 401) {
      aviso(error.message, 'malo');
    }
  }
  mostrar();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.error(`Service worker: ${error.message}`));
}

iniciar();
