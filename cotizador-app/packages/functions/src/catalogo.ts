import type { Candidato, CalibreMm, ContextoCatalogo, Intencion, ObjetivoMm, ProductoEncontrado, Sinonimo } from './dominio.js';
import type { FilaSql, ParamSql, SqlCliente } from './clientes.js';
import { ACABADOS, TIPOS } from './prompts.js';

const TIPOS_SECCION = new Set(['TUBO', 'PERFIL', 'PLATINA', 'ANGULAR']);
const FAMILIAS_TIPO: Record<string, string[]> = {
  PERNO: ['PERNO', 'TORNILLO'],
  TORNILLO: ['TORNILLO', 'PERNO'],
  DISCO: ['DISCO', 'DISCO FLAP'],
};
const TIPOS_CON_DIMENSIONES = new Set([
  'TUBO', 'PERFIL', 'PLATINA', 'ANGULAR', 'VARILLA', 'GYPSUM CANAL', 'GYPSUM POSTE', 'GYPSUM FURRING',
  'DISCO', 'DISCO FLAP', 'LIJA', 'PERNO', 'TORNILLO', 'BISAGRA', 'PLACA', 'LAMINA',
]);
const TOLERANCIA_RELATIVA = 0.08;
const TOLERANCIA_MINIMA_MM = 2.5;
const MAX_CANDIDATOS = 5;

export interface Intento {
  etiqueta: string;
  sql: string;
  params: Record<string, ParamSql>;
  /** Si es true y el intento devuelve filas, no se ejecutan los siguientes. */
  detenerSiHay: boolean;
}

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function aMm(valor: number | null, unidad: string | null): number | null {
  if (valor === null || !Number.isFinite(valor)) return null;
  if (unidad === 'mm') return valor;
  if (unidad === 'cm') return valor * 10;
  return valor * 25.4; // pulgadas por omisión: así se piden los perfiles en ferretería
}

export function calibreAMm(calibre: number | null, calibres: CalibreMm[]): number | null {
  if (calibre === null) return null;
  return calibres.find((c) => c.calibre === calibre)?.espesor_mm ?? null;
}

export function calcularObjetivo(i: Intencion, calibres: CalibreMm[]): ObjetivoMm {
  const espesor = i.espesor !== null ? aMm(i.espesor, i.unidad_espesor ?? 'mm') : calibreAMm(i.calibre, calibres);
  return { a: aMm(i.dim_a, i.unidad_dim), b: aMm(i.dim_b, i.unidad_dim), espesor };
}

export function usaDimensiones(i: Intencion): boolean {
  if (!i.tipo || !TIPOS_CON_DIMENSIONES.has(i.tipo)) return false;
  return i.dim_a !== null || i.espesor !== null || i.calibre !== null || i.grano !== null;
}

/** Si el modelo no definió el tipo pero uno de los términos es un tipo conocido (por ejemplo LAMINA), lo infiere. */
export function inferirTipo(i: Intencion): Intencion {
  if (i.tipo) return i;
  const tipo = i.terminos.find((t) => (TIPOS as readonly string[]).includes(t));
  return tipo ? { ...i, tipo } : i;
}

/** Si todos los tubos (o perfiles) de la lista que indican acabado coinciden, los que no lo indican toman ese acabado. */
export function asumirAcabado(intenciones: Intencion[]): Intencion[] {
  const acabados = new Map<string, string[]>();
  for (const i of intenciones) {
    if (i.tipo && TIPOS_SECCION.has(i.tipo) && i.acabado) acabados.set(i.tipo, [...(acabados.get(i.tipo) ?? []), i.acabado]);
  }
  return intenciones.map((i) => {
    if (!i.tipo || i.acabado || !TIPOS_SECCION.has(i.tipo)) return i;
    const explicitos = acabados.get(i.tipo) ?? [];
    if (explicitos.length >= 2 && new Set(explicitos).size === 1) return { ...i, acabado: explicitos[0] as string, acabado_asumido: true };
    return i;
  });
}

/** Marca los datos indispensables que el renglón no trae, para que la propuesta pida confirmación. */
export function completarAmbiguedad(i: Intencion): Intencion {
  if (i.ambiguo || !i.tipo) return i;
  let falta: string | null = null;
  if ((i.tipo === 'PERNO' || i.tipo === 'TORNILLO') && i.dim_b === null) falta = 'No indica el largo.';
  else if ((i.tipo === 'DISCO' || i.tipo === 'DISCO FLAP') && i.dim_a === null) falta = 'No indica el diámetro.';
  else if (i.tipo === 'LAMINA' && i.espesor === null && i.calibre === null) falta = 'No indica el espesor.';
  else if (TIPOS_SECCION.has(i.tipo) && i.espesor === null && i.calibre === null) falta = 'No indica el espesor.';
  return falta ? { ...i, ambiguo: falta } : i;
}

/** Departamento a usar: el del modelo si es coherente con el tipo de producto; si no, el dominante de ese tipo en el catálogo. */
function departamentoCoherente(i: Intencion, ctx: ContextoCatalogo): string | null {
  const dep = i.departamento ? normalizarTexto(i.departamento) : null;
  const filas = i.tipo ? (ctx.tiposPorDepartamento ?? []).filter((f) => f.tipo === i.tipo) : [];
  if (filas.length === 0) return dep;
  if (dep && filas.some((f) => normalizarTexto(f.departamento) === dep)) return dep;
  return [...filas].sort((a, b) => b.n - a.n)[0]?.departamento ?? dep;
}

function filtroJerarquia(
  i: Intencion,
  ctx: ContextoCatalogo,
  conLinea: boolean,
  conDep = true,
): { where: string[]; params: Record<string, ParamSql> } {
  const where: string[] = [];
  const params: Record<string, ParamSql> = {};
  if (!conDep) return { where, params };
  const dep = departamentoCoherente(i, ctx);
  const filaDep = dep ? ctx.jerarquia.find((f) => normalizarTexto(f.departamento) === dep) : undefined;
  if (filaDep) {
    where.push('p.departamento = @dep');
    params.dep = filaDep.departamento;
    const lin = i.linea ? normalizarTexto(i.linea) : null;
    const filaLin = lin
      ? ctx.jerarquia.find((f) => f.departamento === filaDep.departamento && normalizarTexto(f.linea) === lin)
      : undefined;
    if (conLinea && filaLin) {
      where.push('p.linea = @lin');
      params.lin = filaLin.linea;
    }
  }
  return { where, params };
}

const SELECT_BASE = (puntaje: string): string =>
  `SELECT TOP ${MAX_CANDIDATOS} p.sku, p.descripcion, p.presentacion, p.presentaciones, p.marca_real AS marca, p.departamento, p.linea,
       a.tipo, a.acabado, a.a_mm, a.b_mm, a.c_mm, a.calibre, a.grano, CAST(${puntaje} AS FLOAT) AS puntaje
FROM dbo.dim_producto p
JOIN dbo.dim_producto_atributos a ON a.sku = p.sku
LEFT JOIN dbo.dim_calibre k ON k.calibre = a.calibre`;

const tolerancia = (param: string): string =>
  `CASE WHEN ${param} * ${TOLERANCIA_RELATIVA} > ${TOLERANCIA_MINIMA_MM} THEN ${param} * ${TOLERANCIA_RELATIVA} ELSE ${TOLERANCIA_MINIMA_MM} END`;

function filtroTipo(tipo: string, params: Record<string, ParamSql>): string {
  const familia = FAMILIAS_TIPO[tipo] ?? [tipo];
  familia.forEach((t, k) => {
    params[`tipo${k}`] = t;
  });
  return `a.tipo IN (${familia.map((_, k) => `@tipo${k}`).join(', ')})`;
}

/** Completa la intención con el vocabulario del oficio (track = canal, galu. = galvanizado). No pisa lo que ya definió el modelo. */
export function expandirSinonimos(i: Intencion, texto: string, sinonimos: Sinonimo[]): Intencion {
  const simple = (s: string): string => ` ${normalizarTexto(s).replace(/[^A-Z0-9]+/g, ' ').trim()} `;
  const t = simple(texto);
  const salida: Intencion = { ...i, terminos: [...i.terminos] };
  const nuevos: string[] = [];
  for (const s of sinonimos) {
    if (!t.includes(simple(s.termino))) continue;
    const equivalente = normalizarTexto(s.equivalente);
    if ((ACABADOS as readonly string[]).includes(equivalente)) {
      salida.acabado ??= equivalente;
      continue;
    }
    nuevos.push(...equivalente.split(' '));
    salida.departamento ??= s.departamento;
  }
  salida.terminos = [...new Set([...nuevos, ...salida.terminos])].slice(0, 4);
  return salida;
}

function intentoDimensiones(i: Intencion, ctx: ContextoCatalogo, estricto: boolean, conDep = true): Intento {
  const objetivo = calcularObjetivo(i, ctx.calibres);
  // Solo departamento: el modelo suele equivocar la línea (estructural vs industrial) y el tipo ya acota el universo.
  const { where: wJer, params: pJer } = filtroJerarquia(i, ctx, false, conDep);
  const params: Record<string, ParamSql> = { ...pJer };
  const where: string[] = [filtroTipo(i.tipo as string, params), ...wJer];
  const partes: string[] = [];

  if (i.acabado) {
    params.acabado = i.acabado;
    if (estricto) where.push('a.acabado = @acabado');
    else partes.push('CASE WHEN a.acabado = @acabado THEN 0 ELSE 100 END');
  }

  const seccion = i.tipo !== null && TIPOS_SECCION.has(i.tipo) && objetivo.a !== null && objetivo.b !== null;
  if (seccion && objetivo.a !== null && objetivo.b !== null) {
    const menor = 'CASE WHEN a.a_mm <= a.b_mm THEN a.a_mm ELSE a.b_mm END';
    const mayor = 'CASE WHEN a.a_mm <= a.b_mm THEN a.b_mm ELSE a.a_mm END';
    params.tlo = Math.min(objetivo.a, objetivo.b);
    params.thi = Math.max(objetivo.a, objetivo.b);
    where.push('a.a_mm IS NOT NULL AND a.b_mm IS NOT NULL');
    partes.push(`100.0 * ABS(${menor} - @tlo) / @tlo`, `100.0 * ABS(${mayor} - @thi) / @thi`);
    if (estricto) where.push(`ABS(${menor} - @tlo) <= ${tolerancia('@tlo')}`, `ABS(${mayor} - @thi) <= ${tolerancia('@thi')}`);
  } else {
    if (objetivo.a !== null) {
      params.ta = objetivo.a;
      where.push('a.a_mm IS NOT NULL');
      partes.push('100.0 * ABS(a.a_mm - @ta) / @ta');
      if (estricto) where.push(`ABS(a.a_mm - @ta) <= ${tolerancia('@ta')}`);
    }
    if (objetivo.b !== null) {
      params.tb = objetivo.b;
      partes.push('100.0 * ABS(ISNULL(a.b_mm, 0) - @tb) / @tb');
    }
  }

  if (i.espesor !== null && objetivo.espesor !== null && objetivo.espesor > 0) {
    params.tc = objetivo.espesor;
    partes.push('100.0 * ABS(ISNULL(a.c_mm, 0) - @tc) / @tc');
  } else if (i.calibre !== null) {
    if (objetivo.espesor !== null && objetivo.espesor > 0) {
      params.espcal = objetivo.espesor;
      partes.push('100.0 * ABS(ISNULL(k.espesor_mm, 0) - @espcal) / @espcal');
    } else {
      params.cal = i.calibre;
      partes.push('10.0 * ABS(ISNULL(a.calibre, 0) - @cal)');
    }
  }

  if (i.grano !== null) {
    params.grano = i.grano;
    if (estricto) where.push('a.grano = @grano');
    else partes.push('ABS(ISNULL(a.grano, 0) - @grano) / 10.0');
  }

  const puntaje = partes.length > 0 ? partes.join(' + ') : '0';
  return {
    etiqueta: estricto ? 'dimensiones-estricto' : conDep ? 'dimensiones-cercano' : 'dimensiones-global',
    sql: `${SELECT_BASE(puntaje)}\nWHERE ${where.join('\n  AND ')}\nORDER BY puntaje, p.sku`,
    params,
    detenerSiHay: !estricto,
  };
}

function escaparLike(termino: string): string {
  return termino.replace(/[%_[]/g, (m) => `[${m}]`);
}

interface OpcionesTerminos {
  etiqueta: string;
  conTipo: boolean;
  conLinea: boolean;
  conDep?: boolean;
  conjuncion: 'y' | 'o';
  usarTerminos: boolean;
}

function intentoTerminos(i: Intencion, ctx: ContextoCatalogo, o: OpcionesTerminos): Intento | null {
  const terminos = o.usarTerminos ? i.terminos.slice(0, 4) : [];
  if (o.conTipo && !i.tipo) return null;
  if (o.usarTerminos && terminos.length === 0) return null;
  const { where: wJer, params: pJer } = filtroJerarquia(i, ctx, o.conLinea, o.conDep ?? true);
  const where: string[] = [...wJer];
  const params: Record<string, ParamSql> = { ...pJer };
  const partes: string[] = [];

  if (o.conTipo && i.tipo) where.push(filtroTipo(i.tipo, params));
  const condiciones: string[] = [];
  terminos.forEach((t, idx) => {
    params[`t${idx}`] = `%${escaparLike(t)}%`;
    condiciones.push(`p.texto_busqueda LIKE @t${idx}`);
    partes.push(`CASE WHEN p.texto_busqueda LIKE @t${idx} THEN 0 ELSE 1 END`);
  });
  if (condiciones.length > 0) where.push(o.conjuncion === 'y' ? condiciones.join(' AND ') : `(${condiciones.join(' OR ')})`);
  if (i.acabado) {
    params.acabado = i.acabado;
    partes.push('CASE WHEN a.acabado = @acabado THEN 0 ELSE 0.5 END');
  }
  if (where.length === 0) return null;
  const puntaje = partes.length > 0 ? partes.join(' + ') : '0';
  return {
    etiqueta: o.etiqueta,
    sql: `${SELECT_BASE(puntaje)}\nWHERE ${where.join('\n  AND ')}\nORDER BY puntaje, LEN(p.descripcion), p.sku`,
    params,
    detenerSiHay: true,
  };
}

/**
 * Plan de consultas, de la más estricta a la más amplia. La línea que propone el modelo solo se usa en el primer intento
 * por términos: si se equivocó, el siguiente intento la descarta y conserva el departamento.
 */
export function planBusqueda(i: Intencion, ctx: ContextoCatalogo): Intento[] {
  const plan: Array<Intento | null> = [];
  if (usaDimensiones(i)) {
    plan.push(intentoDimensiones(i, ctx, true), intentoDimensiones(i, ctx, false));
  }
  plan.push(
    intentoTerminos(i, ctx, { etiqueta: 'terminos-tipo-linea', conTipo: true, conLinea: true, conjuncion: 'y', usarTerminos: true }),
    intentoTerminos(i, ctx, { etiqueta: 'terminos-tipo', conTipo: true, conLinea: false, conjuncion: 'y', usarTerminos: true }),
    intentoTerminos(i, ctx, { etiqueta: 'terminos-todos', conTipo: false, conLinea: false, conjuncion: 'y', usarTerminos: true }),
    intentoTerminos(i, ctx, { etiqueta: 'terminos-alguno', conTipo: false, conLinea: false, conjuncion: 'o', usarTerminos: true }),
    intentoTerminos(i, ctx, { etiqueta: 'solo-tipo', conTipo: true, conLinea: false, conjuncion: 'y', usarTerminos: false }),
  );
  // Último recurso: el departamento del modelo es una preferencia, no una verdad. Si no dio resultados se busca sin él.
  if (usaDimensiones(i)) plan.push(intentoDimensiones(i, ctx, false, false));
  plan.push(
    intentoTerminos(i, ctx, { etiqueta: 'terminos-tipo-global', conTipo: true, conLinea: false, conDep: false, conjuncion: 'y', usarTerminos: true }),
    intentoTerminos(i, ctx, { etiqueta: 'terminos-global', conTipo: false, conLinea: false, conDep: false, conjuncion: 'o', usarTerminos: true }),
  );
  const vistos = new Set<string>();
  return plan.filter((p): p is Intento => {
    if (p === null) return false;
    const clave = p.sql + JSON.stringify(p.params);
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}
const numero = (v: unknown): number | null => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const texto = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** Convierte una medida escrita ("3/4", "1 1/2", "1.1/2", "1.5", "1,5") a número. Devuelve null si no se entiende. */
export function parseMedida(valor: unknown): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor !== 'string') return null;
  const t = valor.trim().replace(',', '.').replace(/["”″]|\s*pulg(adas)?\.?$/gi, '').trim();
  let m = /^(\d+)[ .\-](\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) / Number(m[2]);
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Una fracción (1/4, 3/16) es pulgadas; un número simple (1, 1.5) es milímetros. */
export function unidadEspesor(escrito: unknown): 'mm' | 'pulg' {
  return typeof escrito === 'string' && escrito.includes('/') ? 'pulg' : 'mm';
}

export function aCandidato(f: FilaSql): Candidato {
  return {
    sku: String(f.sku),
    descripcion: String(f.descripcion),
    presentacion: texto(f.presentacion),
    presentaciones: texto(f.presentaciones),
    marca: texto(f.marca),
    departamento: String(f.departamento),
    linea: String(f.linea),
    tipo: texto(f.tipo),
    acabado: texto(f.acabado),
    a_mm: numero(f.a_mm),
    b_mm: numero(f.b_mm),
    c_mm: numero(f.c_mm),
    calibre: numero(f.calibre),
    grano: numero(f.grano),
    puntaje: Number(f.puntaje ?? 0),
  };
}

export async function buscarCandidatos(sql: SqlCliente, i: Intencion, ctx: ContextoCatalogo): Promise<Candidato[]> {
  const vistos = new Map<string, Candidato>();
  for (const intento of planBusqueda(i, ctx)) {
    if (vistos.size >= MAX_CANDIDATOS) break;
    const filas = await sql.consultar(intento.sql, intento.params);
    for (const fila of filas) {
      const c = aCandidato(fila);
      if (!vistos.has(c.sku)) vistos.set(c.sku, c);
      if (vistos.size >= MAX_CANDIDATOS) break;
    }
    if (intento.detenerSiHay && vistos.size > 0) break;
  }
  return [...vistos.values()];
}

export async function cargarContexto(sql: SqlCliente): Promise<ContextoCatalogo> {
  const [jerarquia, sinonimos, calibres, tipos] = await Promise.all([
    sql.consultar('SELECT departamento, linea, COUNT(*) AS n FROM dbo.dim_producto GROUP BY departamento, linea'),
    sql.consultar('SELECT termino, equivalente, departamento, linea FROM dbo.dim_sinonimos'),
    sql.consultar('SELECT calibre, espesor_mm FROM dbo.dim_calibre'),
    sql.consultar(
      'SELECT a.tipo, p.departamento, COUNT(*) AS n FROM dbo.dim_producto_atributos a JOIN dbo.dim_producto p ON p.sku = a.sku WHERE a.tipo IS NOT NULL GROUP BY a.tipo, p.departamento',
    ),
  ]);
  return {
    tiposPorDepartamento: tipos.map((f) => ({ tipo: String(f.tipo), departamento: String(f.departamento), n: Number(f.n) })),
    jerarquia: jerarquia.map((f) => ({ departamento: String(f.departamento), linea: String(f.linea), n: Number(f.n) })),
    sinonimos: sinonimos.map((f) => ({
      termino: String(f.termino),
      equivalente: String(f.equivalente),
      departamento: texto(f.departamento),
      linea: texto(f.linea),
    })),
    calibres: calibres.map((f) => ({ calibre: Number(f.calibre), espesor_mm: Number(f.espesor_mm) })),
  };
}

export async function skusExistentes(sql: SqlCliente, skus: string[]): Promise<Set<string>> {
  const unicos = [...new Set(skus)];
  if (unicos.length === 0) return new Set();
  const params: Record<string, ParamSql> = {};
  unicos.forEach((s, idx) => {
    params[`s${idx}`] = s;
  });
  const filas = await sql.consultar(`SELECT sku FROM dbo.dim_producto WHERE sku IN (${unicos.map((_, idx) => `@s${idx}`).join(', ')})`, params);
  return new Set(filas.map((f) => String(f.sku)));
}



/** Búsqueda manual para cambiar el SKU de un renglón: términos en cualquier orden, o un SKU exacto. */
export async function buscarPorTexto(sql: SqlCliente, consulta: string): Promise<ProductoEncontrado[]> {
  const terminos = [...new Set(normalizarTexto(consulta).split(/[^A-Z0-9/".#-]+/).filter((t) => t.length >= 2))].slice(0, 5);
  if (terminos.length === 0) return [];
  const params: Record<string, ParamSql> = {};
  const condiciones = terminos.map((t, idx) => {
    params[`t${idx}`] = `%${escaparLike(t)}%`;
    return `p.texto_busqueda LIKE @t${idx}`;
  });
  let donde = condiciones.join(' AND ');
  if (terminos.length === 1) {
    params.sku = consulta.trim();
    donde = `(${donde} OR p.sku = @sku)`;
  }
  const filas = await sql.consultar(
    `SELECT TOP 10 p.sku, p.descripcion, p.presentacion, p.marca_real AS marca, p.linea FROM dbo.dim_producto p WHERE ${donde} ORDER BY LEN(p.descripcion), p.sku`,
    params,
  );
  return filas.map((f) => ({
    sku: String(f.sku), descripcion: String(f.descripcion), presentacion: texto(f.presentacion), marca: texto(f.marca), linea: String(f.linea),
  }));
}


