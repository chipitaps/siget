import { api } from '../api.js';
import { aviso, campo, dialogo, dinero, el, medidor, nivelProducto, numero, referencia, selector, tabla } from '../dom.js';
import { icono } from '../iconos.js';
import { tablaMovimientos } from './movimientos.js';

async function editarProducto(producto, alGuardar) {
  const categorias = await api('/categorias');
  const entrada = (nombre, atributos = {}) =>
    el('input', { name: nombre, required: true, value: producto?.[nombre] ?? '', ...atributos });
  const controles = {
    codigo: entrada('codigo', { maxlength: 20, autocapitalize: 'characters', pattern: '[A-Za-z0-9\\-]{3,20}' }),
    nombre: entrada('nombre', { maxlength: 100 }),
    categoria_id: selector({ required: true }, categorias.map((c) => [c.id, c.nombre]), producto?.categoria_id),
    medida: entrada('medida', { maxlength: 40 }),
    material: entrada('material', { maxlength: 40 }),
    unidad_medida: selector({}, [['UNIDAD', 'Unidad'], ['CAJA', 'Caja'], ['PAQUETE', 'Paquete']], producto?.unidad_medida),
    precio_compra: entrada('precio_compra', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal' }),
    precio_venta: entrada('precio_venta', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal' }),
    stock_minimo: entrada('stock_minimo', { type: 'number', min: 0, step: 1, inputmode: 'numeric' }),
  };
  const etiquetas = {
    codigo: 'Código', nombre: 'Nombre', categoria_id: 'Categoría', medida: 'Medida', material: 'Material',
    unidad_medida: 'Unidad de medida', precio_compra: 'Precio de compra', precio_venta: 'Precio de venta',
    stock_minimo: 'Stock mínimo',
  };
  const numericos = ['categoria_id', 'precio_compra', 'precio_venta', 'stock_minimo'];

  dialogo(producto ? `Editar ${producto.codigo}` : 'Nuevo producto',
    el('div', { class: 'rejilla' }, Object.entries(controles).map(([n, c]) => campo(etiquetas[n], c))),
    'Guardar',
    async () => {
      const cuerpo = Object.fromEntries(Object.entries(controles).map(([n, c]) =>
        [n, numericos.includes(n) ? Number(c.value) : c.value]));
      const respuesta = await api(producto ? `/productos/${producto.id}` : '/productos', {
        metodo: producto ? 'PUT' : 'POST', cuerpo,
      });
      aviso('Producto guardado');
      alGuardar(producto?.id ?? respuesta.id);
    });
}

function nuevaCategoria() {
  const nombre = el('input', { required: true, minlength: 3, maxlength: 40 });
  dialogo('Nueva categoría', campo('Nombre', nombre), 'Crear', async () => {
    await api('/categorias', { metodo: 'POST', cuerpo: { nombre: nombre.value } });
    aviso('Categoría creada');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

export async function vistaProductos({ usuario, parametros }) {
  const categorias = await api('/categorias');
  const resultados = el('div', { 'aria-live': 'polite' });
  const busqueda = el('input', { type: 'search', placeholder: 'Código, nombre, medida o material', value: parametros.get('q') ?? '' });
  const categoria = selector({}, [['', 'Todas'], ...categorias.map((c) => [c.id, c.nombre])], '');
  const nivel = selector({}, [['', 'Todas'], ['bajo', 'Existencias bajas'], ['agotado', 'Agotadas']], parametros.get('nivel') ?? '');
  const situacion = selector({}, [['activos', 'Activos'], ['inactivos', 'Inactivos'], ['todos', 'Todos']], 'activos');
  let consulta = 0;
  let espera;

  const cargar = async () => {
    const actual = ++consulta;
    const filtros = new URLSearchParams({
      q: busqueda.value, categoria: categoria.value, nivel: nivel.value, estado: situacion.value,
    });
    const productos = await api(`/productos?${filtros}`);
    if (actual !== consulta) {
      return;
    }
    resultados.replaceChildren(
      el('p', { class: 'conteo' }, `${numero(productos.length)} ${productos.length === 1 ? 'referencia' : 'referencias'}`),
      tabla([
        { titulo: 'Producto', clase: 'cabeza', celda: (p) => referencia(p.id, p.codigo, p.nombre) },
        { titulo: 'Categoría', celda: (p) => p.categoria },
        { titulo: 'Medida', celda: (p) => p.medida },
        { titulo: 'Material', celda: (p) => p.material },
        { titulo: 'Existencia', clase: 'barra-nivel', celda: (p) => medidor(p.existencia, p.stock_minimo) },
        { titulo: 'Venta', clase: 'num', celda: (p) => dinero(p.precio_venta) },
        { titulo: 'Estado', celda: nivelProducto },
      ], productos, 'Ninguna referencia coincide con la búsqueda', 'fichas'));
  };
  const intentar = () => cargar().catch((error) => aviso(error.message, 'malo'));

  busqueda.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(intentar, 250);
  });
  [categoria, nivel, situacion].forEach((c) => c.addEventListener('change', intentar));
  await cargar();

  return [
    el('div', { class: 'titulo' },
      el('h1', {}, 'Productos'),
      usuario.rol === 'ADMINISTRADOR' && el('div', { class: 'acciones' },
        el('button', { type: 'button', class: 'secundario', onclick: nuevaCategoria }, 'Nueva categoría'),
        el('button', { type: 'button', onclick: () => editarProducto(null, (id) => { location.hash = `#/productos/${id}`; }) }, icono('mas'), 'Nuevo producto'))),
    el('div', { class: 'filtros' },
      campo('Buscar', busqueda), campo('Categoría', categoria), campo('Nivel', nivel), campo('Estado', situacion)),
    resultados,
  ];
}

export async function vistaProducto({ usuario, id, recargar }) {
  const [producto, historial] = await Promise.all([
    api(`/productos/${id}`),
    api(`/movimientos?producto=${id}`),
  ]);
  const dato = (titulo, valor) => el('div', {}, el('dt', {}, titulo), el('dd', {}, valor));
  const alternar = () => dialogo(
    producto.activo ? `Desactivar ${producto.codigo}` : `Activar ${producto.codigo}`,
    el('p', {}, producto.activo
      ? 'La referencia conserva su historial y deja de admitir movimientos.'
      : 'La referencia vuelve a admitir movimientos.'),
    producto.activo ? 'Desactivar' : 'Activar',
    async () => {
      await api(`/productos/${id}/estado`, { metodo: 'PATCH', cuerpo: { activo: !producto.activo } });
      aviso('Estado actualizado');
      recargar();
    });

  return [
    el('p', { class: 'volver' }, el('a', { href: '#/productos' }, '← Productos')),
    el('div', { class: 'titulo' },
      el('h1', {}, `${producto.codigo} · ${producto.nombre}`),
      el('div', { class: 'acciones' },
        producto.activo && el('a', { class: 'boton', href: `#/movimientos?producto=${producto.id}` }, 'Registrar movimiento'),
        usuario.rol === 'ADMINISTRADOR' && el('button', { type: 'button', class: 'secundario', onclick: () => editarProducto(producto, recargar) }, 'Editar'),
        usuario.rol === 'ADMINISTRADOR' && el('button', { type: 'button', class: 'secundario', onclick: alternar }, producto.activo ? 'Desactivar' : 'Activar'))),
    el('div', { class: 'ficha' },
      el('div', { class: 'existencia' },
        el('strong', {}, numero(producto.existencia)), el('span', {}, 'en existencia'),
        medidor(producto.existencia, producto.stock_minimo), nivelProducto(producto)),
      el('dl', {},
        dato('Categoría', producto.categoria),
        dato('Medida', producto.medida),
        dato('Material', producto.material),
        dato('Unidad de medida', producto.unidad_medida.toLowerCase()),
        dato('Precio de compra', dinero(producto.precio_compra)),
        dato('Precio de venta', dinero(producto.precio_venta)),
        dato('Stock mínimo', numero(producto.stock_minimo)))),
    el('h2', {}, `Historial (${numero(historial.total)})`),
    tablaMovimientos(historial.movimientos),
  ];
}
