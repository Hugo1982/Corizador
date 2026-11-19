import {
  asumirAcabado, buscarCandidatos, calcularObjetivo, calibreAMm, cargarContexto, completarAmbiguedad, expandirSinonimos, inferirTipo, normalizarTexto,
  parseMedida, skusExistentes, unidadEspesor,
} from './catalogo.js';
import { ErrorServicio, type LlmFn, type SqlCliente } from './clientes.js';
import type {
  Candidato,
  Certeza,
  ContextoCatalogo,
  EntradaProcesar,
  Intencion,
  LineaExtraida,
  LineaPropuesta,
  ResultadoProcesar,
  ResumenProceso,
  UnidadMedida,
} from './dominio.js';
import { ACABADOS, PROMPT_EXTRACCION, PROMPT_INTERPRETACION, PROMPT_SELECCION, TIPOS } from './prompts.js';

export const LIMITES = {
  archivos: 8,
  caracteresTexto: 60_000,
  caracteresImagenes: 9_000_000,
  lineas: 200,
  lote: 40,
  concurrencia: 4,
} as const;

export interface Deps {
  llm: LlmFn;
  sql: SqlCliente;
  deployments: { extraccion: string; seleccion: string };
  ahora?: () => number;
  /** Solo para diagnóstico local: recibe los resultados intermedios. Nunca se usa en producción. */
  depurar?: (evento: string, datos: unknown) => void;
}

const SCHEMA_EXTRACCION = {
  type: 'object',
  additionalProperties: false,
  required: ['lineas'],
  properties: {
    lineas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cantidad', 'texto_original', 'lectura_probable', 'legible'],
        properties: {
          cantidad: { type: ['number', 'null'] },
          texto_original: { type: 'string' },
          lectura_probable: { type: 'string' },
          legible: { type: 'boolean' },
        },
      },
    },
  },
};

const nulo = (tipo: string): { type: string[] } => ({ type: [tipo, 'null'] });

const SCHEMA_INTERPRETACION = {
  type: 'object',
  additionalProperties: false,
  required: ['lineas'],
  properties: {
    lineas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['n', 'tipo', 'terminos', 'acabado', 'dim_a', 'dim_b', 'unidad_dim', 'espesor', 'calibre', 'grano', 'departamento', 'linea', 'ambiguo'],
        properties: {
          n: { type: 'integer' },
          tipo: { type: ['string', 'null'], enum: [...TIPOS, null] },
          terminos: { type: 'array', items: { type: 'string' } },
          acabado: { type: ['string', 'null'], enum: [...ACABADOS, null] },
          dim_a: nulo('string'),
          dim_b: nulo('string'),
          unidad_dim: { type: ['string', 'null'], enum: ['pulg', 'mm', 'cm', null] },
          espesor: nulo('string'),
          calibre: nulo('integer'),
          grano: nulo('integer'),
          departamento: nulo('string'),
          linea: nulo('string'),
          ambiguo: nulo('string'),
        },
      },
    },
  },
};

const SCHEMA_SELECCION = {
  type: 'object',
  additionalProperties: false,
  required: ['lineas'],
  properties: {
    lineas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['n', 'sku', 'certeza', 'observaciones', 'revisar'],
        properties: {
          n: { type: 'integer' },
          sku: nulo('string'),
          certeza: { type: 'string', enum: ['Alta', 'Media', 'Baja'] },
          observaciones: { type: 'string' },
          revisar: { type: 'boolean' },
        },
      },
    },
  },
};

interface Seleccion {
  n: number;
  sku: string | null;
  certeza: Certeza;
  observaciones: string;
  revisar: boolean;
}

const lotes = <T>(items: T[], tamano: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += tamano) out.push(items.slice(i, i + tamano));
  return out;
};

async function mapConLimite<T, R>(items: T[], limite: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const resultados = new Array<R>(items.length);
  let siguiente = 0;
  const trabajadores = Array.from({ length: Math.min(limite, items.length) }, async () => {
    while (siguiente < items.length) {
      const idx = siguiente++;
      resultados[idx] = await fn(items[idx] as T);
    }
  });
  await Promise.all(trabajadores);
  return resultados;
}

const numeroOnulo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function validarEntrada(entrada: EntradaProcesar): string | null {
  if (!entrada || !Array.isArray(entrada.archivos) || entrada.archivos.length === 0) return 'Adjunta al menos un archivo o pega el texto de la lista.';
  if (entrada.archivos.length > LIMITES.archivos) return `Máximo ${LIMITES.archivos} archivos por lista.`;
  let texto = 0;
  let imagenes = 0;
  for (const a of entrada.archivos) {
    if (a.tipo !== 'imagen' && a.tipo !== 'texto') return 'Tipo de archivo no soportado.';
    if (typeof a.contenido !== 'string' || a.contenido.length === 0) return 'Hay un archivo vacío.';
    if (a.tipo === 'texto') texto += a.contenido.length;
    else imagenes += a.contenido.length;
  }
  if (texto > LIMITES.caracteresTexto) return 'El texto de la lista es demasiado largo.';
  if (imagenes > LIMITES.caracteresImagenes) return 'Las imágenes son demasiado pesadas. Reduce su tamaño o envía menos páginas.';
  return null;
}

export async function extraerLineas(entrada: EntradaProcesar, deps: Deps, vocabulario: string[] = []): Promise<LineaExtraida[]> {
  const partes: Array<Record<string, unknown>> = [{ type: 'text', text: 'Transcribe las listas de los archivos adjuntos.' }];
  if (vocabulario.length > 0) {
    partes.push({ type: 'text', text: `Vocabulario frecuente del oficio (te ayuda a leer letra difícil; no lo agregues si no está escrito): ${vocabulario.join(', ')}.` });
  }
  for (const a of entrada.archivos) {
    if (a.tipo === 'imagen') {
      partes.push({ type: 'image_url', image_url: { url: `data:${a.mime ?? 'image/png'};base64,${a.contenido}`, detail: 'high' } });
    } else {
      partes.push({ type: 'text', text: `Texto de la lista${a.nombre ? ` (${a.nombre})` : ''}:\n${a.contenido}` });
    }
  }
  const res = (await deps.llm({
    deployment: deps.deployments.extraccion,
    system: PROMPT_EXTRACCION,
    user: partes,
    schemaName: 'lineas_extraidas',
    schema: SCHEMA_EXTRACCION,
  })) as { lineas?: Array<{ cantidad: number | null; texto_original: string; lectura_probable?: string; legible: boolean }> };
  return (res.lineas ?? [])
    .filter((l) => typeof l.texto_original === 'string' && l.texto_original.trim() !== '')
    .map((l, idx) => ({
      n: idx + 1,
      cantidad: numeroOnulo(l.cantidad),
      texto_original: l.texto_original.trim(),
      lectura_probable: (l.lectura_probable ?? '').trim() || l.texto_original.trim(),
      legible: l.legible !== false,
    }));
}

function jerarquiaCompacta(ctx: ContextoCatalogo): string {
  const porDep = new Map<string, string[]>();
  for (const f of ctx.jerarquia) {
    const lineas = porDep.get(f.departamento) ?? [];
    lineas.push(f.linea);
    porDep.set(f.departamento, lineas);
  }
  return [...porDep.entries()].map(([dep, lineas]) => `${dep}: ${lineas.sort().join(' | ')}`).join('\n');
}

const PALABRAS_VACIAS = new Set(['PARA', 'CON', 'LOS', 'LAS', 'UNA', 'UNOS', 'UNAS', 'DEL', 'SIN', 'POR', 'TUBOS']);

/** Intención por omisión si el modelo no devuelve un renglón: palabras del texto como términos. */
function intencionPorOmision(l: LineaExtraida): Intencion {
  const terminos = [...new Set(normalizarTexto(`${l.lectura_probable} ${l.texto_original}`)
    .split(/[^A-Z0-9]+/)
    .filter((w) => w.length > 3 && !/^\d+$/.test(w) && !PALABRAS_VACIAS.has(w)))]
    .slice(0, 4);
  return {
    n: l.n, tipo: null, terminos, acabado: null, acabado_asumido: false, dim_a: null, dim_b: null, unidad_dim: null, espesor: null,
    unidad_espesor: null, calibre: null, grano: null, departamento: null, linea: null, ambiguo: null,
  };
}

function sanear(raw: Record<string, unknown>, l: LineaExtraida): Intencion {
  const tipo = typeof raw.tipo === 'string' && (TIPOS as readonly string[]).includes(raw.tipo) ? raw.tipo : null;
  const acabado = typeof raw.acabado === 'string' && (ACABADOS as readonly string[]).includes(raw.acabado) ? raw.acabado : null;
  const terminos = Array.isArray(raw.terminos)
    ? [...new Set(raw.terminos.filter((t): t is string => typeof t === 'string').map(normalizarTexto).filter((t) => t.length > 0))].slice(0, 4)
    : [];
  const unidad = (v: unknown): UnidadMedida | null => (v === 'pulg' || v === 'mm' || v === 'cm' ? v : null);
  return {
    n: l.n,
    tipo,
    terminos,
    acabado,
    acabado_asumido: false,
    dim_a: parseMedida(raw.dim_a),
    dim_b: parseMedida(raw.dim_b),
    unidad_dim: unidad(raw.unidad_dim),
    espesor: parseMedida(raw.espesor),
    unidad_espesor: raw.espesor === null || raw.espesor === undefined ? null : unidadEspesor(raw.espesor),
    calibre: numeroOnulo(raw.calibre),
    grano: numeroOnulo(raw.grano),
    departamento: typeof raw.departamento === 'string' ? raw.departamento : null,
    linea: typeof raw.linea === 'string' ? raw.linea : null,
    ambiguo: typeof raw.ambiguo === 'string' && raw.ambiguo.trim() !== '' ? raw.ambiguo.trim() : null,
  };
}

export async function interpretarLineas(lineas: LineaExtraida[], ctx: ContextoCatalogo, deps: Deps): Promise<Intencion[]> {
  const jerarquia = jerarquiaCompacta(ctx);
  const vocabulario = ctx.sinonimos.map((s) => ({ termino: s.termino, equivalente: s.equivalente }));
  const porLote = await mapConLimite(lotes(lineas, LIMITES.lote), LIMITES.concurrencia, async (lote) => {
    const res = (await deps.llm({
      deployment: deps.deployments.seleccion,
      system: PROMPT_INTERPRETACION,
      user: JSON.stringify({
        tipos_permitidos: TIPOS,
        acabados_permitidos: ACABADOS,
        jerarquia_departamento_linea: jerarquia,
        vocabulario_del_oficio: vocabulario,
        renglones: lote.map((l) => ({ n: l.n, texto: l.texto_original, lectura_probable: l.lectura_probable })),
      }),
      schemaName: 'intenciones',
      schema: SCHEMA_INTERPRETACION,
      reasoningEffort: 'low',
    })) as { lineas?: Array<Record<string, unknown>> };
    const porN = new Map((res.lineas ?? []).map((r) => [Number(r.n), r]));
    return lote.map((l) => {
      const raw = porN.get(l.n);
      const base = raw ? sanear(raw, l) : intencionPorOmision(l);
      return expandirSinonimos(base, `${l.texto_original} ${l.lectura_probable}`, ctx.sinonimos);
    });
  });
  return porLote.flat();
}

function difCalibre(c: Candidato, espesorObjetivo: number | null, ctx: ContextoCatalogo): number | null {
  const mm = calibreAMm(c.calibre, ctx.calibres);
  return mm === null || espesorObjetivo === null ? null : Math.round(Math.abs(mm - espesorObjetivo) * 1000) / 1000;
}

export async function seleccionarSku(
  lineas: LineaExtraida[],
  intenciones: Intencion[],
  candidatos: Candidato[][],
  ctx: ContextoCatalogo,
  deps: Deps,
): Promise<Map<number, Seleccion>> {
  const items = lineas.map((l, idx) => {
    const intencion = intenciones[idx] as Intencion;
    const objetivo = calcularObjetivo(intencion, ctx.calibres);
    return {
      n: l.n,
      cantidad: l.cantidad,
      texto_original: l.texto_original,
      lectura_probable: l.lectura_probable,
      interpretacion: {
        tipo: intencion.tipo, acabado: intencion.acabado, acabado_asumido: intencion.acabado_asumido, calibre: intencion.calibre,
        grano: intencion.grano, terminos: intencion.terminos, falta_dato: intencion.ambiguo,
      },
      objetivo_mm: objetivo,
      candidatos: (candidatos[idx] ?? []).map((c) => ({
        sku: c.sku, descripcion: c.descripcion, presentacion: c.presentacion, presentaciones: c.presentaciones,
        marca: c.marca, linea: c.linea, acabado: c.acabado, a_mm: c.a_mm, b_mm: c.b_mm, c_mm: c.c_mm,
        calibre: c.calibre, calibre_mm: calibreAMm(c.calibre, ctx.calibres), dif_calibre_mm: difCalibre(c, objetivo.espesor, ctx), grano: c.grano,
      })),
    };
  });
  const resultados = new Map<number, Seleccion>();
  const respuestas = await mapConLimite(lotes(items, LIMITES.lote), LIMITES.concurrencia, async (lote) => {
    const res = (await deps.llm({
      deployment: deps.deployments.seleccion,
      system: PROMPT_SELECCION,
      user: JSON.stringify({ renglones: lote }),
      schemaName: 'selecciones',
      schema: SCHEMA_SELECCION,
      reasoningEffort: 'low',
    })) as { lineas?: Seleccion[] };
    return res.lineas ?? [];
  });
  for (const s of respuestas.flat()) resultados.set(Number(s.n), s);
  return resultados;
}

function armarLinea(
  l: LineaExtraida,
  intencion: Intencion | undefined,
  cands: Candidato[],
  sel: Seleccion | undefined,
  existentes: Set<string>,
): LineaPropuesta {
  let elegido: Candidato | undefined;
  let certeza: Certeza = 'Baja';
  let observaciones = '';
  let revisar = false;

  if (cands.length === 0) {
    observaciones = '⚠️ No hay candidatos en el catálogo para este renglón; busca el SKU manualmente.';
    revisar = true;
  } else {
    elegido = cands.find((c) => c.sku === sel?.sku && existentes.has(c.sku));
    if (elegido && sel) {
      certeza = sel.certeza;
      observaciones = sel.observaciones.trim();
      revisar = sel.revisar || certeza !== 'Alta';
      const mejor = Math.min(...cands.map((c) => c.puntaje));
      const empatados = cands.filter((c) => Math.abs(c.puntaje - mejor) < 1e-9).length;
      if (certeza === 'Alta' && empatados > 1 && Math.abs(elegido.puntaje - mejor) < 1e-9) {
        certeza = 'Media';
        revisar = true;
        observaciones = `⚠️ ${observaciones} Hay ${empatados} artículos que cumplen por igual; confirma cuál.`.trim();
      }
      const notas: string[] = [];
      const obsNorm = normalizarTexto(observaciones);
      if (intencion?.acabado_asumido && !obsNorm.includes('ASUMID')) {
        notas.push(`Acabado ${intencion.acabado?.toLowerCase()} asumido por el resto de la lista.`);
      }
      if (intencion?.ambiguo) {
        const dato = ['LARGO', 'ESPESOR', 'DIAMETRO'].find((k) => normalizarTexto(intencion.ambiguo ?? '').includes(k));
        if (!(dato && obsNorm.includes(dato))) notas.push(intencion.ambiguo);
      }
      const hayDatoFaltante = Boolean(intencion?.acabado_asumido || intencion?.ambiguo);
      if (hayDatoFaltante && certeza === 'Alta') certeza = 'Media';
      if (hayDatoFaltante) revisar = true;
      if (notas.length > 0) observaciones = `${observaciones} ${notas.join(' ')}`.trim();
    } else {
      elegido = cands.find((c) => existentes.has(c.sku));
      observaciones = '⚠️ No se pudo confirmar el artículo con el modelo; se propone el candidato más cercano. Confírmalo.';
      revisar = true;
    }
  }

  if (l.cantidad === null) {
    observaciones = `${observaciones} ⚠️ Cantidad no indicada.`.trim();
    revisar = true;
  }
  if (!l.legible) {
    observaciones = `${observaciones} ⚠️ Letra poco legible: confirma la transcripción.`.trim();
    revisar = true;
  }
  if (revisar && !observaciones.includes('⚠️')) observaciones = `⚠️ ${observaciones}`.trim();

  return {
    n: l.n,
    cantidad: l.cantidad,
    texto_original: l.texto_original,
    legible: l.legible,
    sku: elegido?.sku ?? null,
    descripcion_catalogo: elegido?.descripcion ?? null,
    presentacion: elegido?.presentacion ?? null,
    marca: elegido?.marca ?? null,
    linea: elegido?.linea ?? null,
    certeza,
    observaciones,
    revisar,
    alternativas: cands.filter((c) => c.sku !== elegido?.sku).slice(0, 3).map((c) => ({ sku: c.sku, descripcion: c.descripcion })),
  };
}

function resumir(lineas: LineaPropuesta[]): ResumenProceso {
  return {
    total: lineas.length,
    alta: lineas.filter((l) => l.certeza === 'Alta' && l.sku !== null).length,
    media: lineas.filter((l) => l.certeza === 'Media' && l.sku !== null).length,
    baja: lineas.filter((l) => l.certeza === 'Baja' && l.sku !== null).length,
    sinSku: lineas.filter((l) => l.sku === null).length,
    revisar: lineas.filter((l) => l.revisar).length,
  };
}

const RESUMEN_VACIO: ResumenProceso = { total: 0, alta: 0, media: 0, baja: 0, sinSku: 0, revisar: 0 };

export async function procesarLista(entrada: EntradaProcesar, deps: Deps): Promise<ResultadoProcesar> {
  const ahora = deps.ahora ?? Date.now;
  const inicio = ahora();
  const fallo = (codigo: string, mensaje: string): ResultadoProcesar => ({
    ok: false, codigo, mensaje, lineas: [], resumen: RESUMEN_VACIO, duracionMs: ahora() - inicio,
  });

  const problema = validarEntrada(entrada);
  if (problema) return fallo('ENTRADA_INVALIDA', problema);

  try {
    const ctx = await cargarContexto(deps.sql);
    const vocabulario = [...new Set(ctx.sinonimos.filter((s) => s.termino.length > 3).map((s) => s.termino))];
    const extraidas = await extraerLineas(entrada, deps, vocabulario);
    if (extraidas.length === 0) return fallo('SIN_LINEAS', 'No se encontraron renglones en los archivos. Prueba con una imagen más clara.');
    if (extraidas.length > LIMITES.lineas) return fallo('DEMASIADAS_LINEAS', `La lista tiene más de ${LIMITES.lineas} renglones; divídela en partes.`);

    const interpretadas = await interpretarLineas(extraidas, ctx, deps);
    const intenciones = asumirAcabado(interpretadas.map(inferirTipo)).map(completarAmbiguedad);
    deps.depurar?.('extraidas', extraidas);
    deps.depurar?.('intenciones', intenciones);
    const candidatos = await mapConLimite(intenciones, LIMITES.concurrencia, async (i) => {
      const cands = await buscarCandidatos(deps.sql, i, ctx);
      if (cands.length > 0) return cands;
      // Red de seguridad: palabras del propio renglón, sin depender del departamento propuesto por el modelo.
      const linea = extraidas[i.n - 1];
      return linea ? buscarCandidatos(deps.sql, { ...intencionPorOmision(linea), departamento: null }, ctx) : [];
    });
    deps.depurar?.('candidatos', candidatos.map((c) => c.map((x) => `${x.sku} ${x.descripcion} [${x.puntaje.toFixed(1)}]`)));
    const selecciones = await seleccionarSku(extraidas, intenciones, candidatos, ctx, deps);

    const propuestos = candidatos.flat().map((c) => c.sku);
    const existentes = await skusExistentes(deps.sql, propuestos);
    const lineas = extraidas.map((l, idx) => armarLinea(l, intenciones[idx], candidatos[idx] ?? [], selecciones.get(l.n), existentes));

    return { ok: true, codigo: 'OK', mensaje: '', lineas, resumen: resumir(lineas), duracionMs: ahora() - inicio };
  } catch (e) {
    if (e instanceof ErrorServicio) return fallo(e.codigo, e.message);
    console.error('procesarLista: error inesperado', e instanceof Error ? e.name : 'desconocido');
    return fallo('ERROR_INTERNO', 'Ocurrió un error inesperado al procesar la lista.');
  }
}

