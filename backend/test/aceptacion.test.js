import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { claves, levantar, Navegador, prepararBase, productoPorCodigo } from './ayudas.js';

describe('Prueba empresarial de aceptación', () => {
  let admin;
  let servicio;
  let operador;
  let administrador;
  let detalleId;
  const ids = {};

  const existencias = async () => {
    const salida = {};
    for (const codigo of ['TOR-001', 'TUE-001', 'ARA-001', 'PER-001', 'REM-001']) {
      salida[codigo] = (await productoPorCodigo(operador, codigo)).existencia;
    }
    return salida;
  };

  const mover = (codigo, tipo, cantidad, justificacion) =>
    operador.pedir('POST', '/movimientos', { producto_id: ids[codigo], tipo, cantidad, justificacion });

  before(async () => {
    admin = await prepararBase({ soloAceptacion: true });
    servicio = await levantar();
    operador = new Navegador(servicio.base);
    administrador = new Navegador(servicio.base);
    assert.equal((await operador.entrar('operador', claves.operador)).estado, 200);
    assert.equal((await administrador.entrar('admin', claves.admin)).estado, 200);
    for (const codigo of ['TOR-001', 'TUE-001', 'ARA-001', 'PER-001', 'REM-001']) {
      ids[codigo] = (await productoPorCodigo(operador, codigo)).id;
    }
  });

  after(async () => {
    await servicio.cerrar();
    await admin.end();
  });

  it('parte del inventario inicial del propietario', async () => {
    assert.deepEqual(await existencias(), {
      'TOR-001': 100, 'TUE-001': 200, 'ARA-001': 150, 'PER-001': 80, 'REM-001': 250,
    });
  });

  const movimientos = [
    ['1. Entrada de 50 tornillos TOR-001', 'TOR-001', 'ENTRADA', 50, 'Compra a proveedor', 150],
    ['2. Salida de 30 tornillos TOR-001', 'TOR-001', 'SALIDA', 30, 'Venta en mostrador', 120],
    ['3. Salida de 25 tuercas TUE-001', 'TUE-001', 'SALIDA', 25, 'Venta en mostrador', 175],
    ['4. Entrada de 40 pernos PER-001', 'PER-001', 'ENTRADA', 40, 'Compra a proveedor', 120],
    ['5. Salida de 100 remaches REM-001', 'REM-001', 'SALIDA', 100, 'Venta en mostrador', 150],
  ];

  for (const [titulo, codigo, tipo, cantidad, justificacion, resultante] of movimientos) {
    it(titulo, async () => {
      const respuesta = await mover(codigo, tipo, cantidad, justificacion);
      assert.equal(respuesta.estado, 201);
      assert.equal(respuesta.datos.existencia_resultante, resultante);
    });
  }

  it('6. Rechaza la salida de 500 arandelas ARA-001', async () => {
    const respuesta = await mover('ARA-001', 'SALIDA', 500, 'Venta en mostrador');
    assert.equal(respuesta.estado, 409);
    assert.match(respuesta.datos.error, /Existencias insuficientes/);
    assert.equal((await productoPorCodigo(operador, 'ARA-001')).existencia, 150);
  });

  it('7. El historial conserva anterior, resultante, fecha, usuario y justificación', async () => {
    const { datos } = await operador.pedir('GET', '/movimientos');
    assert.equal(datos.total, 10);
    for (const movimiento of datos.movimientos) {
      for (const campo of ['codigo', 'tipo', 'cantidad', 'existencia_anterior', 'existencia_resultante', 'fecha', 'responsable', 'justificacion']) {
        assert.notEqual(movimiento[campo], undefined);
        assert.notEqual(movimiento[campo], null);
      }
    }
    assert.deepEqual(await existencias(), {
      'TOR-001': 120, 'TUE-001': 175, 'ARA-001': 150, 'PER-001': 120, 'REM-001': 150,
    });
  });

  it('8 y 9. Registra el conteo de 118 tornillos con diferencia -2 sin cambiar existencias', async () => {
    const respuesta = await operador.pedir('POST', '/auditorias', {
      observaciones: 'Conteo físico de la estantería de tornillos',
      detalles: [{ producto_id: ids['TOR-001'], cantidad_contada: 118, nota: 'Faltan dos unidades en la gaveta' }],
    });
    assert.equal(respuesta.estado, 201);
    assert.equal(respuesta.datos.detalles[0].diferencia, -2);
    assert.equal((await productoPorCodigo(operador, 'TOR-001')).existencia, 120);
    const auditoria = await operador.pedir('GET', `/auditorias/${respuesta.datos.id}`);
    assert.equal(auditoria.datos.detalles[0].estado, 'PENDIENTE');
    detalleId = auditoria.datos.detalles[0].id;
  });

  it('10. Niega el ajuste al operador', async () => {
    const respuesta = await operador.pedir('POST', `/auditorias/detalles/${detalleId}/ajustar`, { motivo: 'Intento del operador' });
    assert.equal(respuesta.estado, 403);
    assert.equal((await productoPorCodigo(operador, 'TOR-001')).existencia, 120);
    const bitacora = await administrador.pedir('GET', '/bitacora');
    assert.ok(bitacora.datos.some((e) => e.accion === 'ACCESO_DENEGADO' && e.usuario === 'operador'));
  });

  it('11. El administrador autoriza el ajuste', async () => {
    const respuesta = await administrador.pedir('POST', `/auditorias/detalles/${detalleId}/ajustar`, { motivo: 'Faltante verificado en el conteo' });
    assert.equal(respuesta.estado, 201);
    assert.equal(respuesta.datos.tipo, 'AJUSTE');
    assert.equal(respuesta.datos.existencia_anterior, 120);
    assert.equal(respuesta.datos.existencia_resultante, 118);
    const repetido = await administrador.pedir('POST', `/auditorias/detalles/${detalleId}/ajustar`, { motivo: 'Segundo intento' });
    assert.equal(repetido.estado, 409);
  });

  it('12 y 13. Los datos y la sesión persisten después de reiniciar el backend', async () => {
    const antes = await existencias();
    await servicio.cerrar();
    servicio = await levantar();
    operador.base = servicio.base;
    administrador.base = servicio.base;
    assert.deepEqual(await existencias(), antes);
    assert.equal(antes['TOR-001'], 118);
    assert.equal((await operador.pedir('GET', '/movimientos')).datos.total, 11);
    assert.equal((await operador.pedir('GET', '/auditorias')).datos.length, 1);
  });

  it('el panel calcula los indicadores desde la base de datos', async () => {
    const { datos } = await operador.pedir('GET', '/panel');
    assert.deepEqual(datos.indicadores, {
      referencias: 5,
      unidades: 118 + 175 + 150 + 120 + 150,
      agotados: 0,
      bajos: 0,
      movimientos: 11,
      diferencias: 1,
      diferencias_pendientes: 0,
    });
  });

  it('las existencias coinciden con la suma del historial', async () => {
    const { rows } = await admin.query(
      `SELECT p.codigo
         FROM productos p
         LEFT JOIN movimientos m ON m.producto_id = p.id
        GROUP BY p.id
       HAVING p.existencia <> coalesce(sum(m.existencia_resultante - m.existencia_anterior), 0)`,
    );
    assert.deepEqual(rows, []);
  });
});
