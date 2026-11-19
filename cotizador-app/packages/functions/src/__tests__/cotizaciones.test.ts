import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FilaSql, ParamSql, SqlCliente } from '../clientes.js';
import { aliasDesdeCorreo, guardarCotizacion, validarLineas, type DatosCotizaciones } from '../cotizaciones.js';
import type { GuardarCotizacionEntrada, LineaAGuardar } from '../dominio.js';

const linea = (n: number, extra: Partial<LineaAGuardar> = {}): LineaAGuardar => ({
  n, sku: `DEMO-00000${n}`, cantidad: 2, observaciones: '', texto_original: `renglón ${n}`, descripcion_catalogo: `ARTICULO ${n}`, certeza: 'Alta', ...extra,
});

function sqlConCatalogo(skus: string[]): SqlCliente {
  return {
    async consultar(_texto: string, params: Record<string, ParamSql> = {}): Promise<FilaSql[]> {
      return Object.values(params).filter((v): v is string => typeof v === 'string' && skus.includes(v)).map((sku) => ({ sku }));
    },
    async cerrar() {},
  };
}

function datosFalsos(opciones: { fallarEnLinea?: number } = {}) {
  const cabeceras: Array<Record<string, unknown>> = [];
  const lineas: Array<Record<string, unknown>> = [];
  const borrados: Array<Record<string, unknown>> = [];
  const data: DatosCotizaciones = {
    Cotizacion: {
      async create(v) { cabeceras.push(v); return { id: 'cot-1' }; },
      async delete(f) { borrados.push(f); return undefined; },
    },
    CotizacionLinea: {
      async create(v) {
        if (opciones.fallarEnLinea === lineas.length + 1) throw new Error('falla simulada');
        lineas.push(v);
        return undefined;
      },
    },
  };
  return { data, cabeceras, lineas, borrados };
}

const identidad = { ownerId: 'sub-123', email: 'Maria.Lopez@Contoso.com' };
const fecha = new Date('2026-11-19T12:00:00Z');

test('el alias es la parte local del correo, en minúsculas y sin caracteres raros', () => {
  assert.equal(aliasDesdeCorreo('Maria.Lopez@Contoso.com'), 'maria.lopez');
  assert.equal(aliasDesdeCorreo('a b$c@example.com'), 'abc');
  assert.equal(aliasDesdeCorreo(''), 'desconocido');
  assert.equal(aliasDesdeCorreo(undefined), 'desconocido');
});

test('validarLineas rechaza cantidades inválidas, certezas desconocidas y listas vacías o enormes', () => {
  assert.equal(validarLineas({ origen: 'x', lineas: [] }).ok, false);
  assert.equal(validarLineas({ origen: 'x', lineas: [linea(1, { cantidad: 0 })] }).ok, false);
  assert.equal(validarLineas({ origen: 'x', lineas: [linea(1, { cantidad: Number.NaN })] }).ok, false);
  assert.equal(validarLineas({ origen: 'x', lineas: [linea(1, { certeza: 'Muy alta' as never })] }).ok, false);
  assert.equal(validarLineas({ origen: 'x', lineas: [linea(1, { sku: '' })] }).ok, false);
  assert.equal(validarLineas({ origen: 'x', lineas: Array.from({ length: 201 }, (_, i) => linea(i + 1)) }).ok, false);
  assert.equal(validarLineas({ origen: 'x', lineas: [linea(1, { sku: null })] }).ok, true);
});

test('guarda la cabecera y los renglones con alias y dueño del servidor', async () => {
  const { data, cabeceras, lineas } = datosFalsos();
  const entrada: GuardarCotizacionEntrada = {
    origen: 'lista.png',
    lineas: [linea(1), linea(2, { certeza: 'Media', observaciones: '⚠️ Revisar' })],
  };
  const r = await guardarCotizacion(entrada, identidad, { data, sql: sqlConCatalogo(['DEMO-000001', 'DEMO-000002']), ahora: () => fecha });
  assert.equal(r.ok, true);
  assert.equal(r.vendedor_alias, 'maria.lopez');
  assert.equal(r.cotizacionId, 'cot-1');
  assert.equal(r.lineasGuardadas, 2);
  assert.equal(cabeceras[0]!.owner_id, 'sub-123');
  assert.equal(cabeceras[0]!.vendedor_alias, 'maria.lopez');
  assert.equal(cabeceras[0]!.total_lineas, 2);
  assert.equal(cabeceras[0]!.lineas_por_revisar, 1);
  assert.equal(lineas.length, 2);
  assert.deepEqual(lineas[0]!.cotizacion, { id: 'cot-1' });
  assert.equal(lineas[1]!.vendedor_alias, 'maria.lopez');
  assert.equal(lineas[1]!.owner_id, 'sub-123');
  assert.equal(lineas[1]!.observaciones, '⚠️ Revisar');
});

test('un SKU que no existe en el catálogo se rechaza antes de guardar nada', async () => {
  const { data, cabeceras } = datosFalsos();
  const r = await guardarCotizacion({ origen: 'x', lineas: [linea(1), linea(2, { sku: 'NO-EXISTE' })] }, identidad, { data, sql: sqlConCatalogo(['DEMO-000001']) });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 'SKU_DESCONOCIDO');
  assert.match(r.mensaje, /NO-EXISTE/);
  assert.equal(cabeceras.length, 0);
});

test('si falla un renglón se borra la cabecera y no queda una cotización a medias', async () => {
  const { data, borrados } = datosFalsos({ fallarEnLinea: 2 });
  const r = await guardarCotizacion({ origen: 'x', lineas: [linea(1), linea(2)] }, identidad, { data, sql: sqlConCatalogo(['DEMO-000001', 'DEMO-000002']) });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 'ERROR_AL_GUARDAR');
  assert.deepEqual(borrados, [{ id: { eq: 'cot-1' } }]);
});

test('un renglón sin SKU se guarda sin SKU (la interfaz ya lo marcó para revisar)', async () => {
  const { data, lineas } = datosFalsos();
  const r = await guardarCotizacion({ origen: 'x', lineas: [linea(1, { sku: null, certeza: 'Baja' })] }, identidad, { data, sql: sqlConCatalogo([]) });
  assert.equal(r.ok, true);
  assert.equal(lineas[0]!.sku, undefined);
});
