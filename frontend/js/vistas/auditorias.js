import { api } from '../api.js';
import { aviso, campo, conSigno, dialogo, el, enviar, estado, fecha, momento, numero, referencia, selector, tabla } from '../dom.js';
import { icono } from '../iconos.js';

const estadosDetalle = {
  SIN_DIFERENCIA: ['Sin diferencia', 'bueno'],
  PENDIENTE: ['Pendiente', 'alerta'],
  AJUSTADA: ['Ajustada', 'info'],
  RECHAZADA: ['Rechazada', 'neutro'],
};

export async function vistaAuditorias() {
  const auditorias = await api('/auditorias');
  return [
    el('div', { class: 'titulo' },
      el('h1', {}, 'Auditoría física'),
      el('a', { class: 'boton', href: '#/auditorias/nueva' }, icono('mas'), 'Nuevo conteo')),
    tabla([
      { titulo: 'Auditoría', clase: 'cabeza', celda: (a) => el('a', { class: 'referencia', href: `#/auditorias/${a.id}` }, el('b', {}, `N.º ${a.id}`)) },
      { titulo: 'Fecha y hora', celda: (a) => momento(a.creada_en) },
      { titulo: 'Responsable', celda: (a) => a.responsable },
      { titulo: 'Observaciones', clase: 'ancho', celda: (a) => a.observaciones },
      { titulo: 'Productos', clase: 'num', celda: (a) => numero(a.productos) },
      { titulo: 'Diferencias', clase: 'num', celda: (a) => numero(a.diferencias) },
      {
        titulo: 'Estado',
        celda: (a) => (a.pendientes > 0 ? estado(`${a.pendientes} pendiente(s)`, 'alerta') : estado('Cerrada', 'bueno')),
      },
    ], auditorias, 'Aún no hay conteos registrados', 'fichas'),
  ];
}

export async function vistaNuevoConteo() {
  const productos = await api('/productos?estado=activos');
  const observaciones = el('input', { required: true, minlength: 5, maxlength: 300, placeholder: 'Zona o motivo del conteo' });
  const lineas = el('div', { class: 'lineas' });
  const registradas = new Set();

  const agregar = () => {
    const producto = selector({ required: true },
      [['', 'Selecciona una referencia'], ...productos.map((p) => [p.id, `${p.codigo} · ${p.nombre}`])]);
    const contada = el('input', { type: 'number', required: true, min: 0, max: 1000000, step: 1, inputmode: 'numeric' });
    const nota = el('input', { maxlength: 300, placeholder: 'Obligatoria si hay diferencia' });
    const linea = { producto, contada, nota };
    const nodo = el('div', { class: 'linea' },
      campo('Referencia', producto), campo('Cantidad contada', contada), campo('Nota', nota),
      el('button', {
        type: 'button', class: 'secundario', onclick: () => {
          if (registradas.size > 1) {
            registradas.delete(linea);
            nodo.remove();
          }
        },
      }, 'Quitar'));
    registradas.add(linea);
    lineas.append(nodo);
  };
  agregar();

  const formulario = el('form', { class: 'bloque' },
    campo('Observaciones', observaciones),
    lineas,
    el('p', { class: 'error', role: 'alert' }),
    el('div', { class: 'acciones' },
      el('button', { type: 'button', class: 'secundario', onclick: agregar }, 'Agregar referencia'),
      el('button', { type: 'submit' }, 'Registrar conteo')));

  enviar(formulario, async () => {
    const respuesta = await api('/auditorias', {
      metodo: 'POST',
      cuerpo: {
        observaciones: observaciones.value,
        detalles: [...registradas].map((l) => ({
          producto_id: Number(l.producto.value), cantidad_contada: Number(l.contada.value), nota: l.nota.value,
        })),
      },
    });
    aviso('Conteo registrado. El inventario no se modificó.');
    location.hash = `#/auditorias/${respuesta.id}`;
  });

  return [
    el('p', { class: 'volver' }, el('a', { href: '#/auditorias' }, '← Auditoría física')),
    el('h1', {}, 'Nuevo conteo'),
    formulario,
  ];
}

export async function vistaAuditoria({ id, recargar }) {
  const auditoria = await api(`/auditorias/${id}`);

  const resolver = (detalle, accion) => () => {
    const ajustar = accion === 'ajustar';
    const motivo = el('input', { required: true, minlength: 5, maxlength: 300 });
    dialogo(ajustar ? `Autorizar ajuste de ${detalle.codigo}` : `Rechazar diferencia de ${detalle.codigo}`,
      [
        el('p', {}, ajustar
          ? `La existencia pasará de ${numero(detalle.existencia_actual)} a ${numero(detalle.existencia_actual + detalle.diferencia)}.`
          : 'La existencia no cambia y la diferencia queda en el historial.'),
        campo('Motivo', motivo),
      ],
      ajustar ? 'Autorizar ajuste' : 'Rechazar',
      async () => {
        await api(`/auditorias/detalles/${detalle.id}/${accion}`, { metodo: 'POST', cuerpo: { motivo: motivo.value } });
        aviso(ajustar ? 'Ajuste aplicado' : 'Diferencia rechazada');
        recargar();
      });
  };

  return [
    el('p', { class: 'volver' }, el('a', { href: '#/auditorias' }, '← Auditoría física')),
    el('h1', {}, `Auditoría N.º ${auditoria.id}`),
    el('p', { class: 'nota' }, `${fecha(auditoria.creada_en)} · ${auditoria.responsable} · ${auditoria.observaciones}`),
    tabla([
      { titulo: 'Producto', clase: 'cabeza', celda: (d) => referencia(d.producto_id, d.codigo, d.producto) },
      { titulo: 'Sistema', clase: 'num', celda: (d) => numero(d.existencia_sistema) },
      { titulo: 'Contado', clase: 'num', celda: (d) => numero(d.cantidad_contada) },
      {
        titulo: 'Diferencia',
        clase: 'num',
        celda: (d) => el('strong', { class: d.diferencia === 0 ? 'igual' : 'distinto' }, conSigno(d.diferencia)),
      },
      { titulo: 'Nota', clase: 'ancho', celda: (d) => d.nota ?? '—' },
      { titulo: 'Estado', celda: (d) => estado(...estadosDetalle[d.estado]) },
      {
        titulo: 'Resolución',
        clase: 'ancho',
        celda: (d) => {
          if (d.estado === 'PENDIENTE') {
            return el('div', { class: 'acciones' },
              el('button', { type: 'button', onclick: resolver(d, 'ajustar') }, 'Autorizar ajuste'),
              el('button', { type: 'button', class: 'secundario', onclick: resolver(d, 'rechazar') }, 'Rechazar'));
          }
          return d.resuelta_por ? `${d.resuelta_por}, ${fecha(d.resuelta_en)}: ${d.motivo_resolucion}` : '—';
        },
      },
    ], auditoria.detalles, '', 'fichas'),
  ];
}
