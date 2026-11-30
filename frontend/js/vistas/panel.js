import { api } from '../api.js';
import { el, estado, fecha, medidor, numero, par, referencia, tabla, tipoMovimiento } from '../dom.js';
import { icono } from '../iconos.js';

export async function vistaPanel() {
  const { indicadores, alertas, recientes } = await api('/panel');
  const cifra = (titulo, valor, enlace, tono) =>
    el('a', { class: `cifra ${valor > 0 && tono ? tono : ''}`, href: enlace },
      el('span', {}, titulo), el('strong', {}, numero(valor)));

  return [
    el('div', { class: 'titulo' },
      el('h1', {}, 'Panel de control'),
      el('div', { class: 'acciones' },
        el('a', { class: 'boton', href: '#/movimientos' }, icono('mas'), 'Registrar movimiento'))),
    el('div', { class: 'cifras' },
      cifra('Referencias activas', indicadores.referencias, '#/productos'),
      cifra('Unidades disponibles', indicadores.unidades, '#/productos'),
      cifra('Movimientos registrados', indicadores.movimientos, '#/movimientos'),
      cifra('Productos agotados', indicadores.agotados, '#/productos?nivel=agotado', 'malo'),
      cifra('Existencias bajas', indicadores.bajos, '#/productos?nivel=bajo', 'alerta'),
      cifra('Diferencias de auditoría', indicadores.diferencias, '#/auditorias', 'info')),
    indicadores.diferencias_pendientes > 0 &&
      el('a', { class: 'llamado', href: '#/auditorias' },
        `Diferencias pendientes de autorización: ${indicadores.diferencias_pendientes}`),
    el('div', { class: 'columnas' },
      el('section', {},
        el('h2', {}, 'Reposición'),
        tabla([
          { titulo: 'Producto', clase: 'cabeza', celda: (p) => referencia(p.id, p.codigo, p.nombre) },
          { titulo: 'Existencia', clase: 'barra-nivel', celda: (p) => medidor(p.existencia, p.stock_minimo) },
          { titulo: 'Estado', celda: (p) => (p.existencia === 0 ? estado('Agotado', 'malo') : estado('Bajo', 'alerta')) },
        ], alertas, 'No hay productos por reponer', 'fichas')),
      el('section', {},
        el('h2', {}, 'Últimos movimientos'),
        tabla([
          { titulo: 'Producto', clase: 'cabeza', celda: (m) => par(el('b', {}, m.codigo), fecha(m.fecha)) },
          { titulo: 'Tipo', celda: (m) => tipoMovimiento(m.tipo) },
          { titulo: 'Cantidad', clase: 'num', celda: (m) => numero(m.cantidad) },
          { titulo: 'Queda', clase: 'num', celda: (m) => el('b', {}, numero(m.existencia_resultante)) },
          { titulo: 'Responsable', celda: (m) => m.responsable },
        ], recientes, 'Aún no hay movimientos', 'fichas'))),
  ];
}
