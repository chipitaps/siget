import { api } from '../api.js';
import { el, estado, fecha, numero, tabla, tipoMovimiento } from '../dom.js';

export async function vistaPanel() {
  const { indicadores, alertas, recientes } = await api('/panel');
  const cifra = (titulo, valor, enlace, tono) =>
    el('a', { class: `cifra ${valor > 0 && tono ? tono : ''}`, href: enlace },
      el('strong', {}, numero(valor)), el('span', {}, titulo));

  return [
    el('h1', {}, 'Panel de control'),
    el('div', { class: 'cifras' },
      cifra('Referencias activas', indicadores.referencias, '#/productos'),
      cifra('Unidades disponibles', indicadores.unidades, '#/productos'),
      cifra('Productos agotados', indicadores.agotados, '#/productos?nivel=agotado', 'malo'),
      cifra('Existencias bajas', indicadores.bajos, '#/productos?nivel=bajo', 'alerta'),
      cifra('Movimientos registrados', indicadores.movimientos, '#/movimientos'),
      cifra('Diferencias de auditoría', indicadores.diferencias, '#/auditorias', 'info')),
    indicadores.diferencias_pendientes > 0 &&
      el('p', { class: 'nota' }, el('a', { href: '#/auditorias' },
        `Diferencias pendientes de autorización: ${indicadores.diferencias_pendientes}`)),
    el('div', { class: 'columnas' },
      el('section', {},
        el('h2', {}, 'Reposición'),
        tabla([
          { titulo: 'Producto', celda: (p) => el('a', { href: `#/productos/${p.id}` }, `${p.codigo} · ${p.nombre}`) },
          { titulo: 'Existencia', clase: 'num', celda: (p) => numero(p.existencia) },
          { titulo: 'Mínimo', clase: 'num', celda: (p) => numero(p.stock_minimo) },
          { titulo: 'Estado', celda: (p) => (p.existencia === 0 ? estado('Agotado', 'malo') : estado('Bajo', 'alerta')) },
        ], alertas, 'No hay productos por reponer')),
      el('section', {},
        el('h2', {}, 'Últimos movimientos'),
        tabla([
          { titulo: 'Fecha', celda: (m) => fecha(m.fecha) },
          { titulo: 'Código', celda: (m) => m.codigo },
          { titulo: 'Tipo', celda: (m) => tipoMovimiento(m.tipo) },
          { titulo: 'Cantidad', clase: 'num', celda: (m) => numero(m.cantidad) },
          { titulo: 'Queda', clase: 'num', celda: (m) => numero(m.existencia_resultante) },
          { titulo: 'Responsable', celda: (m) => m.responsable },
        ], recientes, 'Aún no hay movimientos'))),
  ];
}
