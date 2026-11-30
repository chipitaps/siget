import { api } from '../api.js';
import { aviso, campo, el, enviar, momento, numero, referencia, selector, tabla, tipoMovimiento } from '../dom.js';
import { icono } from '../iconos.js';

export function tablaMovimientos(movimientos) {
  return tabla([
    { titulo: 'Producto', clase: 'cabeza', celda: (m) => referencia(m.producto_id, m.codigo, m.producto) },
    { titulo: 'Tipo', celda: (m) => tipoMovimiento(m.tipo) },
    { titulo: 'Cantidad', clase: 'num', celda: (m) => numero(m.cantidad) },
    {
      titulo: 'Anterior → resultante',
      clase: 'num',
      celda: (m) => el('span', { class: 'salto' },
        `${numero(m.existencia_anterior)} → `, el('b', {}, numero(m.existencia_resultante))),
    },
    { titulo: 'Fecha y hora', celda: (m) => momento(m.fecha) },
    { titulo: 'Responsable', celda: (m) => m.responsable },
    {
      titulo: 'Justificación',
      clase: 'ancho',
      celda: (m) => (m.auditoria_id
        ? el('span', {}, m.justificacion, ' · ', el('a', { href: `#/auditorias/${m.auditoria_id}` }, `auditoría ${m.auditoria_id}`))
        : m.justificacion),
    },
  ], movimientos, 'No hay movimientos para mostrar', 'fichas');
}

function interruptor() {
  const opcion = (valor, titulo, dibujo, marcada) => {
    const control = el('input', { type: 'radio', name: 'tipo', value: valor });
    control.checked = marcada;
    return el('label', { class: `opcion ${valor.toLowerCase()}` }, control, el('span', {}, icono(dibujo), titulo));
  };
  const grupo = el('fieldset', { class: 'campo interruptor' },
    el('legend', {}, 'Tipo'),
    el('div', {},
      opcion('ENTRADA', 'Entrada', 'entrada', true),
      opcion('SALIDA', 'Salida', 'salida', false)));
  return { grupo, valor: () => grupo.querySelector('input:checked').value };
}

export async function vistaMovimientos({ parametros }) {
  const productos = await api('/productos?estado=activos');
  const preseleccion = parametros.get('producto') ?? '';
  const opciones = [['', 'Selecciona una referencia'], ...productos.map((p) => [p.id, `${p.codigo} · ${p.nombre}`])];

  const producto = selector({ required: true }, opciones, preseleccion);
  const tipo = interruptor();
  const cantidad = el('input', { type: 'number', required: true, min: 1, max: 1000000, step: 1, inputmode: 'numeric' });
  const justificacion = el('input', { required: true, minlength: 5, maxlength: 300, placeholder: 'Compra, venta, devolución…' });
  const disponible = el('output', {});

  const mostrarDisponible = () => {
    const elegido = productos.find((p) => String(p.id) === producto.value);
    disponible.textContent = elegido ? `Disponible: ${numero(elegido.existencia)}` : '';
  };
  producto.addEventListener('change', mostrarDisponible);
  mostrarDisponible();

  const resultados = el('div', { 'aria-live': 'polite' });
  const filtroProducto = selector({}, [['', 'Todos'], ...productos.map((p) => [p.id, p.codigo])], preseleccion);
  const filtroTipo = selector({}, [['', 'Todos'], ['ENTRADA', 'Entradas'], ['SALIDA', 'Salidas'], ['AJUSTE', 'Ajustes']]);
  const desde = el('input', { type: 'date' });
  const hasta = el('input', { type: 'date' });
  let pagina = 1;

  const cargar = async () => {
    const filtros = new URLSearchParams({ pagina });
    for (const [nombre, control] of Object.entries({ producto: filtroProducto, tipo: filtroTipo, desde, hasta })) {
      if (control.value) {
        filtros.set(nombre, control.value);
      }
    }
    const datos = await api(`/movimientos?${filtros}`);
    const paginas = Math.max(1, Math.ceil(datos.total / datos.porPagina));
    const ir = (destino) => () => {
      pagina = destino;
      cargar().catch((error) => aviso(error.message, 'malo'));
    };
    resultados.replaceChildren(
      el('p', { class: 'conteo' }, `${numero(datos.total)} ${datos.total === 1 ? 'movimiento' : 'movimientos'}`),
      tablaMovimientos(datos.movimientos),
      paginas > 1 ? el('div', { class: 'paginas' },
        el('button', { type: 'button', class: 'secundario', disabled: pagina <= 1, onclick: ir(pagina - 1) }, 'Anterior'),
        el('span', {}, `Página ${pagina} de ${paginas}`),
        el('button', { type: 'button', class: 'secundario', disabled: pagina >= paginas, onclick: ir(pagina + 1) }, 'Siguiente')) : '');
  };

  [filtroProducto, filtroTipo, desde, hasta].forEach((control) => control.addEventListener('change', () => {
    pagina = 1;
    cargar().catch((error) => aviso(error.message, 'malo'));
  }));

  const formulario = el('form', { class: 'registro' },
    campo('Referencia', producto),
    tipo.grupo,
    campo('Cantidad', cantidad),
    campo('Justificación', justificacion),
    el('div', { class: 'pie' }, disponible, el('button', { type: 'submit' }, 'Confirmar movimiento')),
    el('p', { class: 'error', role: 'alert' }));

  enviar(formulario, async () => {
    const registrado = await api('/movimientos', {
      metodo: 'POST',
      cuerpo: {
        producto_id: Number(producto.value),
        tipo: tipo.valor(),
        cantidad: Number(cantidad.value),
        justificacion: justificacion.value,
      },
    });
    aviso(`${registrado.codigo}: ${numero(registrado.existencia_anterior)} → ${numero(registrado.existencia_resultante)}`);
    productos.find((p) => String(p.id) === producto.value).existencia = registrado.existencia_resultante;
    cantidad.value = '';
    justificacion.value = '';
    mostrarDisponible();
    pagina = 1;
    await cargar();
  });

  await cargar();

  return [
    el('h1', {}, 'Movimientos'),
    el('section', { class: 'bloque' }, el('h2', {}, 'Registrar entrada o salida'), formulario),
    el('h2', {}, 'Historial'),
    el('div', { class: 'filtros' },
      campo('Referencia', filtroProducto), campo('Tipo', filtroTipo), campo('Desde', desde), campo('Hasta', hasta)),
    resultados,
  ];
}
