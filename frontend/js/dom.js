export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === null || valor === false) {
      continue;
    }
    if (nombre.startsWith('on')) {
      nodo.addEventListener(nombre.slice(2), valor);
    } else if (nombre === 'class') {
      nodo.className = valor;
    } else if (nombre === 'value') {
      nodo.value = valor;
    } else {
      nodo.setAttribute(nombre, valor === true ? '' : valor);
    }
  }
  for (const hijo of hijos.flat()) {
    if (hijo !== undefined && hijo !== null && hijo !== false) {
      nodo.append(hijo);
    }
  }
  return nodo;
}

const formatoFecha = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'medium',
});
const formatoDia = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric' });
const formatoHora = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', timeStyle: 'medium' });
const formatoNumero = new Intl.NumberFormat('es-CO');
const formatoDinero = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2, minimumFractionDigits: 0 });

export const fecha = (valor) => formatoFecha.format(new Date(valor));
export const numero = (valor) => formatoNumero.format(valor);
export const dinero = (valor) => formatoDinero.format(valor);
export const conSigno = (valor) => (valor > 0 ? `+${numero(valor)}` : numero(valor));

export function par(principal, detalle) {
  return el('span', { class: 'par' }, el('span', {}, principal), el('small', {}, detalle));
}

export const momento = (valor) => par(formatoDia.format(new Date(valor)), formatoHora.format(new Date(valor)));

export function referencia(id, codigo, nombre) {
  return el('a', { class: 'referencia', href: `#/productos/${id}` }, el('b', {}, codigo), el('span', {}, nombre));
}

export function medidor(existencia, minimo) {
  const tono = existencia === 0 ? 'malo' : existencia <= minimo ? 'alerta' : 'bueno';
  const relleno = el('span', {});
  relleno.style.width = `${Math.min(100, (existencia / Math.max(minimo * 2, 1)) * 100)}%`;
  return el('span', { class: `medidor ${tono}` },
    el('span', { class: 'cifras-medidor' }, el('b', {}, numero(existencia)), el('small', {}, `mín. ${numero(minimo)}`)),
    el('span', { class: 'pista', 'aria-hidden': 'true' }, relleno));
}

export function estado(texto, tono) {
  return el('span', { class: `estado ${tono}` }, texto);
}

export const nivelProducto = (producto) => {
  if (!producto.activo) {
    return estado('Inactivo', 'neutro');
  }
  const niveles = { AGOTADO: ['Agotado', 'malo'], BAJO: ['Bajo', 'alerta'], DISPONIBLE: ['Disponible', 'bueno'] };
  return estado(...niveles[producto.nivel]);
};

export const tipoMovimiento = (tipo) => {
  const tipos = { ENTRADA: ['Entrada', 'bueno'], SALIDA: ['Salida', 'alerta'], AJUSTE: ['Ajuste', 'info'] };
  return estado(...tipos[tipo]);
};

export function tabla(columnas, filas, vacio = 'Sin registros', tipo = '') {
  if (!filas.length) {
    return el('p', { class: 'vacio' }, vacio);
  }
  return el('div', { class: `tabla ${tipo}` },
    el('table', {},
      el('thead', {}, el('tr', {}, columnas.map((c) => el('th', { class: c.clase, scope: 'col' }, c.titulo)))),
      el('tbody', {}, filas.map((fila) =>
        el('tr', {}, columnas.map((c) => el('td', { class: c.clase, 'data-titulo': c.titulo }, c.celda(fila))))))));
}

export function campo(etiqueta, control, ayuda) {
  return el('label', { class: 'campo' }, el('span', {}, etiqueta), control, ayuda && el('small', {}, ayuda));
}

export function selector(atributos, opciones, valor) {
  const control = el('select', atributos, opciones.map(([v, t]) => el('option', { value: v }, t)));
  if (valor !== undefined) {
    control.value = valor;
  }
  return control;
}

export function aviso(mensaje, tono = 'bueno') {
  const nodo = el('div', { class: `aviso ${tono}`, role: tono === 'malo' ? 'alert' : undefined }, mensaje);
  document.querySelector('#avisos').append(nodo);
  setTimeout(() => nodo.remove(), tono === 'malo' ? 7000 : 4000);
}

export function enviar(formulario, accion) {
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const boton = evento.submitter;
    if (boton) {
      boton.disabled = true;
    }
    const error = formulario.querySelector('.error');
    if (error) {
      error.textContent = '';
    }
    try {
      await accion();
    } catch (fallo) {
      if (error) {
        error.textContent = fallo.message;
      } else {
        aviso(fallo.message, 'malo');
      }
    } finally {
      if (boton) {
        boton.disabled = false;
      }
    }
  });
  return formulario;
}

export function dialogo(titulo, contenido, textoAccion, accion) {
  const formulario = el('form', {},
    el('h2', {}, titulo),
    contenido,
    el('p', { class: 'error', role: 'alert' }),
    el('div', { class: 'acciones' },
      el('button', { type: 'button', class: 'secundario', onclick: () => ventana.close() }, 'Cancelar'),
      el('button', { type: 'submit' }, textoAccion)));
  const ventana = el('dialog', { onclose: () => ventana.remove() }, formulario);
  enviar(formulario, async () => {
    await accion();
    ventana.close();
  });
  document.body.append(ventana);
  ventana.showModal();
}
