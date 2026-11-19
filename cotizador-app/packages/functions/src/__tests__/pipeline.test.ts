import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FilaSql, LlamadaLlm, ParamSql, SqlCliente } from '../clientes.js';
import { LIMITES, procesarLista, validarEntrada } from '../pipeline.js';

const CANDIDATO = {
  sku: 'DEMO-000010', descripcion: 'TUBO INDUST GALVA 50X25X1.50MM 6MTS', presentacion: 'UND', presentaciones: 'UND', marca: null,
  departamento: 'ACERO', linea: 'TUBO INDUSTRIAL', tipo: 'TUBO', acabado: 'GALVANIZADO', a_mm: 50, b_mm: 25, c_mm: 1.5, calibre: null, grano: null, puntaje: 0,
};

function sqlFalso(candidato: FilaSql | null): SqlCliente & { consultas: string[] } {
  const consultas: string[] = [];
  return {
    consultas,
    async consultar(texto: string, _params?: Record<string, ParamSql>): Promise<FilaSql[]> {
      consultas.push(texto);
      if (texto.includes('GROUP BY departamento')) return [{ departamento: 'ACERO', linea: 'TUBO INDUSTRIAL', n: 10 }];
      if (texto.includes('dim_sinonimos')) return [{ termino: 'galv', equivalente: 'GALVANIZADO', departamento: null, linea: null }];
      if (texto.startsWith('SELECT calibre')) return [{ calibre: 22, espesor_mm: 0.759 }];
      if (texto.includes('GROUP BY a.tipo')) return [{ tipo: 'TUBO', departamento: 'ACERO', n: 300 }];
      if (texto.includes('SELECT sku FROM dbo.dim_producto')) return candidato ? [{ sku: String(candidato.sku) }] : [];
      return candidato ? [candidato] : [];
    },
    async cerrar() {},
  };
}

function llmFalso(opciones: { cantidad?: number | null; legible?: boolean; skuElegido?: string; omitirSeleccion?: boolean } = {}) {
  const llamadas: string[] = [];
  const llm = async (l: LlamadaLlm): Promise<unknown> => {
    llamadas.push(l.schemaName);
    if (l.schemaName === 'lineas_extraidas') {
      return { lineas: [{ cantidad: opciones.cantidad === undefined ? 7 : opciones.cantidad, texto_original: 'tubos de 1 x 2 x 1.5 galv.', legible: opciones.legible ?? true }] };
    }
    if (l.schemaName === 'intenciones') {
      return {
        lineas: [{
          n: 1, tipo: 'TUBO', terminos: [], acabado: 'GALVANIZADO', dim_a: 1, dim_b: 2, unidad_dim: 'pulg', espesor: 1.5,
          unidad_espesor: 'mm', calibre: null, grano: null, departamento: 'ACERO', linea: null, ambiguo: null,
        }],
      };
    }
    if (opciones.omitirSeleccion) return { lineas: [] };
    return { lineas: [{ n: 1, sku: opciones.skuElegido ?? 'DEMO-000010', certeza: 'Alta', observaciones: 'Coincide en medidas y acabado.', revisar: false }] };
  };
  return { llm, llamadas };
}

const entrada = { archivos: [{ tipo: 'texto' as const, contenido: '7 tubos de 1 x 2 x 1.5 galv.' }] };
const deployments = { extraccion: 'extraccion', seleccion: 'seleccion' };

test('flujo completo: tres llamadas al modelo y una propuesta validada contra el catálogo', async () => {
  const { llm, llamadas } = llmFalso();
  const r = await procesarLista(entrada, { llm, sql: sqlFalso(CANDIDATO), deployments });
  assert.equal(r.ok, true);
  assert.deepEqual(llamadas, ['lineas_extraidas', 'intenciones', 'selecciones']);
  assert.equal(r.lineas.length, 1);
  const l = r.lineas[0]!;
  assert.equal(l.sku, 'DEMO-000010');
  assert.equal(l.cantidad, 7);
  assert.equal(l.certeza, 'Alta');
  assert.equal(l.revisar, false);
  assert.deepEqual(r.resumen, { total: 1, alta: 1, media: 0, baja: 0, sinSku: 0, revisar: 0 });
});

test('un SKU fuera de los candidatos no se acepta: se usa el candidato más cercano y se marca para revisar', async () => {
  const { llm } = llmFalso({ skuElegido: 'SKU-INVENTADO' });
  const r = await procesarLista(entrada, { llm, sql: sqlFalso(CANDIDATO), deployments });
  const l = r.lineas[0]!;
  assert.equal(l.sku, 'DEMO-000010');
  assert.equal(l.revisar, true);
  assert.match(l.observaciones, /⚠️/);
});

test('si el modelo no devuelve selección se propone el candidato más cercano con aviso', async () => {
  const { llm } = llmFalso({ omitirSeleccion: true });
  const r = await procesarLista(entrada, { llm, sql: sqlFalso(CANDIDATO), deployments });
  assert.equal(r.lineas[0]!.sku, 'DEMO-000010');
  assert.equal(r.lineas[0]!.revisar, true);
});

test('cantidad faltante y letra ilegible siempre piden revisión', async () => {
  const { llm } = llmFalso({ cantidad: null, legible: false });
  const r = await procesarLista(entrada, { llm, sql: sqlFalso(CANDIDATO), deployments });
  const l = r.lineas[0]!;
  assert.equal(l.cantidad, null);
  assert.equal(l.revisar, true);
  assert.match(l.observaciones, /Cantidad no indicada/);
  assert.match(l.observaciones, /legible/);
});

test('sin candidatos el renglón queda sin SKU y marcado', async () => {
  const { llm } = llmFalso();
  const r = await procesarLista(entrada, { llm, sql: sqlFalso(null), deployments });
  const l = r.lineas[0]!;
  assert.equal(l.sku, null);
  assert.equal(l.certeza, 'Baja');
  assert.equal(l.revisar, true);
  assert.equal(r.resumen.sinSku, 1);
});

test('validarEntrada rechaza entradas vacías o fuera de límites', () => {
  assert.ok(validarEntrada({ archivos: [] }));
  assert.ok(validarEntrada({ archivos: Array.from({ length: LIMITES.archivos + 1 }, () => ({ tipo: 'texto' as const, contenido: 'x' })) }));
  assert.ok(validarEntrada({ archivos: [{ tipo: 'texto', contenido: 'x'.repeat(LIMITES.caracteresTexto + 1) }] }));
  assert.equal(validarEntrada(entrada), null);
});

test('una entrada inválida devuelve un error tipado sin llamar al modelo', async () => {
  const { llm, llamadas } = llmFalso();
  const r = await procesarLista({ archivos: [] }, { llm, sql: sqlFalso(CANDIDATO), deployments });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 'ENTRADA_INVALIDA');
  assert.equal(llamadas.length, 0);
});
