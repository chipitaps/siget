import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { claves, levantar, Navegador, prepararBase, productoPorCodigo } from './ayudas.js';

describe('Reglas de negocio y seguridad', () => {
  let admin;
  let servicio;
  let operador;
  let administrador;
  let tornillo;

  before(async () => {
    admin = await prepararBase();
    servicio = await levantar();
    operador = new Navegador(servicio.base);
    administrador = new Navegador(servicio.base);
    await operador.entrar('operador', claves.operador);
    await administrador.entrar('admin', claves.admin);
    tornillo = await productoPorCodigo(operador, 'TOR-001');
  });

  after(async () => {
    await servicio.cerrar();
    await admin.end();
  });

  const producto = () => ({
    codigo: 'TOR-900', nombre: 'Tornillo de prueba', categoria_id: tornillo.categoria_id, medida: 'M4 × 10',
    material: 'Acero', unidad_medida: 'UNIDAD', precio_compra: 10, precio_venta: 20, stock_minimo: 5,
  });

  it('carga al menos veinte referencias', async () => {
    const { datos } = await operador.pedir('GET', '/productos');
    assert.ok(datos.length >= 20);
  });

  it('responde 401 sin sesión', async () => {
    const anonimo = new Navegador(servicio.base);
    for (const ruta of ['/productos', '/movimientos', '/panel', '/auditorias', '/usuarios', '/bitacora']) {
      assert.equal((await anonimo.pedir('GET', ruta)).estado, 401, ruta);
    }
  });

  it('rechaza peticiones que modifican datos sin la cabecera propia', async () => {
    const respuesta = await operador.pedir('POST', '/movimientos',
      { producto_id: tornillo.id, tipo: 'SALIDA', cantidad: 1, justificacion: 'Sin cabecera' },
      { 'x-requested-with': '' });
    assert.equal(respuesta.estado, 403);
  });

  it('entrega la cookie con HttpOnly y SameSite=Strict', async () => {
    const otro = new Navegador(servicio.base);
    const respuesta = await otro.entrar('operador', claves.operador);
    const cookie = respuesta.cabeceras.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
  });

  it('guarda las contraseñas con scrypt y no en texto plano', async () => {
    const { rows } = await admin.query('SELECT clave_hash FROM usuarios');
    for (const { clave_hash: hash } of rows) {
      assert.match(hash, /^scrypt\$65536\$8\$2\$/);
      assert.ok(!hash.includes(claves.admin) && !hash.includes(claves.operador));
    }
  });

  it('no revela si el usuario existe', async () => {
    const anonimo = new Navegador(servicio.base);
    const inexistente = await anonimo.entrar('nadie', 'Clave-incorrecta-1');
    const equivocada = await anonimo.entrar('admin', 'Clave-incorrecta-1');
    assert.equal(inexistente.estado, 401);
    assert.deepEqual(inexistente.datos, equivocada.datos);
  });

  it('deja inactivas las cuentas registradas hasta que el administrador las activa', async () => {
    const nuevo = new Navegador(servicio.base);
    const clave = claves.operador;
    const registro = await nuevo.pedir('POST', '/auth/registro', { nombre: 'Persona Nueva', usuario: 'nueva', clave });
    assert.equal(registro.estado, 201);
    assert.equal((await nuevo.entrar('nueva', clave)).estado, 403);
    const { datos } = await administrador.pedir('GET', '/usuarios');
    const cuenta = datos.find((u) => u.usuario === 'nueva');
    assert.equal(cuenta.rol, 'OPERADOR');
    assert.equal((await administrador.pedir('PATCH', `/usuarios/${cuenta.id}`, { activo: true, rol: 'OPERADOR' })).estado, 204);
    assert.equal((await nuevo.entrar('nueva', clave)).estado, 200);
    await administrador.pedir('PATCH', `/usuarios/${cuenta.id}`, { activo: false, rol: 'OPERADOR' });
    assert.equal((await nuevo.pedir('GET', '/productos')).estado, 401);
  });

  it('rechaza contraseñas débiles y usuarios repetidos', async () => {
    const anonimo = new Navegador(servicio.base);
    const debil = await anonimo.pedir('POST', '/auth/registro', { nombre: 'Otra Persona', usuario: 'otra', clave: 'corta1' });
    assert.equal(debil.estado, 400);
    const repetido = await anonimo.pedir('POST', '/auth/registro', { nombre: 'Otra Persona', usuario: 'admin', clave: claves.operador });
    assert.equal(repetido.estado, 409);
  });

  it('impide que el operador administre productos, usuarios y bitácora', async () => {
    assert.equal((await operador.pedir('POST', '/productos', producto())).estado, 403);
    assert.equal((await operador.pedir('PUT', `/productos/${tornillo.id}`, producto())).estado, 403);
    assert.equal((await operador.pedir('PATCH', `/productos/${tornillo.id}/estado`, { activo: false })).estado, 403);
    assert.equal((await operador.pedir('GET', '/usuarios')).estado, 403);
    assert.equal((await operador.pedir('GET', '/bitacora')).estado, 403);
  });

  it('impide códigos duplicados', async () => {
    assert.equal((await administrador.pedir('POST', '/productos', producto())).estado, 201);
    const repetido = await administrador.pedir('POST', '/productos', { ...producto(), codigo: 'tor-900' });
    assert.equal(repetido.estado, 409);
    assert.match(repetido.datos.error, /código/);
  });

  it('actualiza un producto sin permitir cambiar su existencia', async () => {
    const respuesta = await administrador.pedir('PUT', `/productos/${tornillo.id}`,
      { ...tornillo, nombre: 'Tornillo hexagonal M6 × 20', existencia: 999999 });
    assert.equal(respuesta.estado, 204);
    assert.equal((await productoPorCodigo(operador, 'TOR-001')).existencia, tornillo.existencia);
  });

  for (const [caso, cantidad] of [['cero', 0], ['negativas', -5], ['decimales', 1.5], ['de texto', '10']]) {
    it(`rechaza cantidades ${caso}`, async () => {
      const respuesta = await operador.pedir('POST', '/movimientos',
        { producto_id: tornillo.id, tipo: 'ENTRADA', cantidad, justificacion: 'Cantidad inválida' });
      assert.equal(respuesta.estado, 400);
    });
  }

  it('exige justificación', async () => {
    const respuesta = await operador.pedir('POST', '/movimientos',
      { producto_id: tornillo.id, tipo: 'ENTRADA', cantidad: 1, justificacion: '   ' });
    assert.equal(respuesta.estado, 400);
  });

  it('no permite registrar ajustes como movimiento directo', async () => {
    const respuesta = await administrador.pedir('POST', '/movimientos',
      { producto_id: tornillo.id, tipo: 'AJUSTE', cantidad: 1, justificacion: 'Ajuste sin auditoría' });
    assert.equal(respuesta.estado, 400);
  });

  it('no mueve productos inactivos', async () => {
    const inactivo = await productoPorCodigo(operador, 'VAR-003');
    await administrador.pedir('PATCH', `/productos/${inactivo.id}/estado`, { activo: false });
    const respuesta = await operador.pedir('POST', '/movimientos',
      { producto_id: inactivo.id, tipo: 'ENTRADA', cantidad: 1, justificacion: 'Producto inactivo' });
    assert.equal(respuesta.estado, 409);
  });

  it('con veinte salidas simultáneas nunca deja existencias negativas', async () => {
    const objetivo = await productoPorCodigo(operador, 'VAR-002');
    assert.equal(objetivo.existencia, 7);
    const respuestas = await Promise.all(Array.from({ length: 20 }, () =>
      operador.pedir('POST', '/movimientos',
        { producto_id: objetivo.id, tipo: 'SALIDA', cantidad: 1, justificacion: 'Salida concurrente' })));
    assert.equal(respuestas.filter((r) => r.estado === 201).length, 7);
    assert.equal(respuestas.filter((r) => r.estado === 409).length, 13);
    assert.equal((await productoPorCodigo(operador, 'VAR-002')).existencia, 0);
  });

  it('exige nota cuando el conteo tiene diferencia y solo admite una pendiente por producto', async () => {
    const objetivo = await productoPorCodigo(operador, 'PER-002');
    const conteo = (nota) => operador.pedir('POST', '/auditorias', {
      observaciones: 'Conteo de pernos',
      detalles: [{ producto_id: objetivo.id, cantidad_contada: objetivo.existencia - 1, nota }],
    });
    assert.equal((await conteo('')).estado, 400);
    assert.equal((await conteo('Falta una unidad')).estado, 201);
    assert.equal((await conteo('Falta una unidad')).estado, 409);
  });

  it('permite al administrador rechazar una diferencia sin mover inventario', async () => {
    const objetivo = await productoPorCodigo(operador, 'ARA-002');
    const { datos } = await operador.pedir('POST', '/auditorias', {
      observaciones: 'Conteo de arandelas',
      detalles: [{ producto_id: objetivo.id, cantidad_contada: objetivo.existencia + 3, nota: 'Sobran tres unidades' }],
    });
    const detalle = (await operador.pedir('GET', `/auditorias/${datos.id}`)).datos.detalles[0];
    const ruta = `/auditorias/detalles/${detalle.id}/rechazar`;
    assert.equal((await operador.pedir('POST', ruta, { motivo: 'Sin permiso' })).estado, 403);
    assert.equal((await administrador.pedir('POST', ruta, { motivo: 'Se repetirá el conteo' })).estado, 204);
    assert.equal((await productoPorCodigo(operador, 'ARA-002')).existencia, objetivo.existencia);
  });

  it('la cuenta de la aplicación no puede alterar el historial', async () => {
    await assert.rejects(servicio.pool.query('UPDATE movimientos SET cantidad = 1'), /permission denied|permiso denegado/);
    await assert.rejects(servicio.pool.query('DELETE FROM movimientos'), /permission denied|permiso denegado/);
    await assert.rejects(servicio.pool.query('DELETE FROM bitacora'), /permission denied|permiso denegado/);
    await assert.rejects(servicio.pool.query('UPDATE auditoria_detalles SET cantidad_contada = 0'), /permission denied|permiso denegado/);
  });

  it('ni el dueño de la base puede reescribir un movimiento confirmado', async () => {
    await assert.rejects(admin.query('UPDATE movimientos SET cantidad = 1'), /no se puede modificar/);
    await assert.rejects(admin.query('DELETE FROM movimientos'), /no se puede modificar/);
    await assert.rejects(admin.query('TRUNCATE movimientos'), /no se puede modificar/);
  });

  it('la base rechaza existencias negativas aunque se salte la aplicación', async () => {
    await assert.rejects(admin.query('UPDATE productos SET existencia = -1 WHERE id = $1', [tornillo.id]), /check/);
  });

  it('cerrar sesión invalida la cookie en el servidor', async () => {
    const temporal = new Navegador(servicio.base);
    await temporal.entrar('operador', claves.operador);
    const cookie = temporal.cookie;
    assert.equal((await temporal.pedir('POST', '/auth/logout')).estado, 204);
    temporal.cookie = cookie;
    assert.equal((await temporal.pedir('GET', '/auth/yo')).estado, 401);
  });

  it('busca por código, nombre o medida sin interpretar comodines', async () => {
    assert.ok((await operador.pedir('GET', '/productos?q=hexagonal')).datos.length >= 3);
    assert.equal((await operador.pedir('GET', '/productos?q=%25')).datos.length, 0);
    assert.equal((await operador.pedir('GET', "/productos?q=' OR 1=1 --")).datos.length, 0);
  });
});
