import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aMm, asumirAcabado, calcularObjetivo, completarAmbiguedad, expandirSinonimos, inferirTipo, parseMedida, planBusqueda, unidadEspesor, usaDimensiones,
} from '../catalogo.js';
import type { ContextoCatalogo, Intencion } from '../dominio.js';

const ctx: ContextoCatalogo = {
  jerarquia: [
    { departamento: 'ACERO', linea: 'TUBO INDUSTRIAL', n: 10 },
    { departamento: 'ACERO', linea: 'MALLAS', n: 5 },
    { departamento: 'CONSTRUCCION', linea: 'CONSTRUCCION LIVIANA', n: 8 },
    { departamento: 'HOGAR', linea: 'MASCOTAS', n: 3 },
  ],
  sinonimos: [],
  calibres: [
    { calibre: 20, espesor_mm: 0.912 },
    { calibre: 22, espesor_mm: 0.759 },
    { calibre: 25, espesor_mm: 0.531 },
  ],
};

const base: Intencion = {
  n: 1, tipo: null, terminos: [], acabado: null, acabado_asumido: false, dim_a: null, dim_b: null, unidad_dim: null, espesor: null,
  unidad_espesor: null, calibre: null, grano: null, departamento: null, linea: null, ambiguo: null,
};

test('aMm convierte pulgadas, cm y mm', () => {
  assert.equal(aMm(1, 'pulg'), 25.4);
  assert.equal(aMm(15, 'cm'), 150);
  assert.equal(aMm(18, 'mm'), 18);
  assert.equal(aMm(2, null), 50.8);
  assert.equal(aMm(null, 'pulg'), null);
});

test('el objetivo usa el calibre cuando no hay espesor', () => {
  const o = calcularObjetivo({ ...base, tipo: 'GYPSUM CANAL', dim_a: 4, unidad_dim: 'pulg', calibre: 22 }, ctx.calibres);
  assert.equal(o.a, 101.6);
  assert.equal(o.espesor, 0.759);
});

test('tubo con medidas: consulta estricta y cercana, filtradas por departamento, con llave sin orientación', () => {
  const i: Intencion = { ...base, tipo: 'TUBO', acabado: 'GALVANIZADO', dim_a: 1, dim_b: 2, unidad_dim: 'pulg', espesor: 1.5, unidad_espesor: 'mm', departamento: 'ACERO' };
  assert.equal(usaDimensiones(i), true);
  const plan = planBusqueda(i, ctx);
  const estricto = plan.find((p) => p.etiqueta === 'dimensiones-estricto');
  const cercano = plan.find((p) => p.etiqueta === 'dimensiones-cercano');
  assert.ok(estricto && cercano);
  assert.match(estricto.sql, /p\.departamento = @dep/);
  assert.match(estricto.sql, /a\.acabado = @acabado/);
  assert.match(estricto.sql, /CASE WHEN a\.a_mm <= a\.b_mm/);
  assert.equal(estricto.params.tlo, 25.4);
  assert.equal(estricto.params.thi, 50.8);
  assert.equal(estricto.params.tc, 1.5);
  assert.doesNotMatch(cercano.sql.split('WHERE')[1]!, /a\.acabado = @acabado/);
  assert.match(cercano.sql, /CASE WHEN a\.acabado = @acabado THEN 0 ELSE 100 END/);
  assert.equal(estricto.detenerSiHay, false);
  assert.equal(cercano.detenerSiHay, true);
});

test('canal con calibre usa el espesor real del calibre y no el número', () => {
  const i: Intencion = { ...base, tipo: 'GYPSUM CANAL', dim_a: 4, unidad_dim: 'pulg', calibre: 22, departamento: 'CONSTRUCCION' };
  const cercano = planBusqueda(i, ctx).find((p) => p.etiqueta === 'dimensiones-cercano');
  assert.ok(cercano);
  assert.equal(cercano.params.espcal, 0.759);
  assert.match(cercano.sql, /k\.espesor_mm/);
});

test('disco con grano: el grano es filtro en la consulta estricta', () => {
  const i: Intencion = { ...base, tipo: 'DISCO FLAP', grano: 120, departamento: 'FERRETERIA' };
  const plan = planBusqueda(i, ctx);
  assert.match(plan[0]!.sql, /a\.grano = @grano/);
});

test('sin medidas el plan va por términos, y el departamento acota la búsqueda', () => {
  const i: Intencion = { ...base, tipo: 'MALLA', terminos: ['PANEL', 'GALVA'], departamento: 'ACERO', linea: 'MALLAS' };
  assert.equal(usaDimensiones(i), false);
  const plan = planBusqueda(i, ctx);
  assert.deepEqual(plan.map((p) => p.etiqueta), [
    'terminos-tipo-linea', 'terminos-tipo', 'terminos-todos', 'terminos-alguno', 'solo-tipo', 'terminos-tipo-global', 'terminos-global',
  ]);
  assert.match(plan[0]!.sql, /p\.texto_busqueda LIKE @t0 AND p\.texto_busqueda LIKE @t1/);
  assert.match(plan[0]!.sql, /p\.linea = @lin/);
  assert.doesNotMatch(plan[1]!.sql, /p\.linea = @lin/);
  assert.equal(plan[0]!.params.t0, '%PANEL%');
});

test('si el modelo se equivoca de línea, el segundo intento la descarta y conserva el departamento', () => {
  const i: Intencion = { ...base, tipo: 'LAMINA', terminos: ['LAMINA', 'DUROCK'], departamento: 'CONSTRUCCION', linea: 'CONSTRUCCION LIVIANA' };
  const [conLinea, sinLinea] = planBusqueda(i, ctx);
  assert.match(conLinea!.sql, /p\.linea = @lin/);
  assert.doesNotMatch(sinLinea!.sql, /p\.linea = @lin/);
  assert.match(sinLinea!.sql, /p\.departamento = @dep/);
});

test('si el departamento del modelo no da resultados, el último recurso busca sin él', () => {
  const i: Intencion = { ...base, tipo: 'SOLDAD', terminos: ['MIG'], departamento: 'HOGAR' };
  const plan = planBusqueda(i, ctx);
  const global = plan.find((p) => p.etiqueta === 'terminos-tipo-global');
  assert.ok(global);
  assert.doesNotMatch(global.sql.split('WHERE')[1]!, /p\.departamento/);
  assert.match(global.sql, /a\.tipo IN \(@tipo0\)/);
  assert.equal(plan.at(-1)!.etiqueta, 'terminos-global');
  const dims: Intencion = { ...base, tipo: 'TUBO', dim_a: 1, dim_b: 2, unidad_dim: 'pulg', departamento: 'HOGAR' };
  const etiquetas = planBusqueda(dims, ctx).map((p) => p.etiqueta);
  assert.ok(etiquetas.includes('dimensiones-global'));
});

test('un departamento incoherente con el tipo se corrige con el dominante de ese tipo', () => {
  const conTipos: ContextoCatalogo = {
    ...ctx,
    jerarquia: [...ctx.jerarquia, { departamento: 'FERRETERIA', linea: 'FIJACION', n: 20 }, { departamento: 'SERVICIOS', linea: 'TALLER', n: 5 }],
    tiposPorDepartamento: [{ tipo: 'SOLDAD', departamento: 'FERRETERIA', n: 60 }, { tipo: 'SOLDAD', departamento: 'ACERO', n: 3 }],
  };
  const mal: Intencion = { ...base, tipo: 'SOLDAD', terminos: ['MIG'], departamento: 'SERVICIOS', linea: 'TALLER' };
  assert.equal(planBusqueda(mal, conTipos)[0]!.params.dep, 'FERRETERIA');
  const bien: Intencion = { ...mal, departamento: 'ACERO', linea: null };
  assert.equal(planBusqueda(bien, conTipos)[0]!.params.dep, 'ACERO');
});

test('en el camino por medidas la línea del modelo no filtra (solo el departamento)', () => {
  const i: Intencion = { ...base, tipo: 'TUBO', dim_a: 1, dim_b: 2, unidad_dim: 'pulg', departamento: 'ACERO', linea: 'TUBO ESTRUCTURAL' };
  const estricto = planBusqueda(i, ctx)[0]!;
  assert.doesNotMatch(estricto.sql, /p\.linea = @lin/);
  assert.match(estricto.sql, /p\.departamento = @dep/);
});

test('parseMedida entiende fracciones, mixtos y decimales', () => {
  assert.equal(parseMedida('3/4'), 0.75);
  assert.equal(parseMedida('1 1/2'), 1.5);
  assert.equal(parseMedida('1.1/2'), 1.5);
  assert.equal(parseMedida('1-5/8'), 1.625);
  assert.equal(parseMedida('1.5'), 1.5);
  assert.equal(parseMedida('1,5'), 1.5);
  assert.equal(parseMedida('4"'), 4);
  assert.equal(parseMedida('mucho'), null);
  assert.equal(parseMedida(null), null);
});

test('el espesor con fracción es pulgadas y el número simple es milímetros', () => {
  assert.equal(unidadEspesor('1/4'), 'pulg');
  assert.equal(unidadEspesor('1.5'), 'mm');
  assert.equal(unidadEspesor('1'), 'mm');
});

test('los tubos sin acabado toman el de la lista solo si todos los que lo indican coinciden', () => {
  const galv = (n: number): Intencion => ({ ...base, n, tipo: 'TUBO', acabado: 'GALVANIZADO', dim_a: 1, dim_b: 2, espesor: 1.5 });
  const sinAcabado: Intencion = { ...base, n: 9, tipo: 'TUBO', dim_a: 2, dim_b: 3, espesor: 1.5 };
  const resuelto = asumirAcabado([galv(1), galv(2), galv(3), sinAcabado])[3]!;
  assert.equal(resuelto.acabado, 'GALVANIZADO');
  assert.equal(resuelto.acabado_asumido, true);

  const mezcla = asumirAcabado([galv(1), { ...galv(2), acabado: 'NEGRO' }, sinAcabado]);
  assert.equal(mezcla[2]!.acabado, null);

  const unico = asumirAcabado([galv(1), sinAcabado]);
  assert.equal(unico[1]!.acabado, null);
});

test('se blindan los datos faltantes aunque el modelo olvide el tipo', () => {
  const sinTipo: Intencion = { ...base, tipo: null, terminos: ['LAMINA', 'DUROCK'] };
  const inferida = inferirTipo(sinTipo);
  assert.equal(inferida.tipo, 'LAMINA');
  assert.equal(completarAmbiguedad(inferida).ambiguo, 'No indica el espesor.');
  assert.equal(inferirTipo({ ...base, terminos: ['DUROCK'] }).tipo, null);
  assert.equal(inferirTipo({ ...base, tipo: 'TUBO', terminos: ['LAMINA'] }).tipo, 'TUBO');
});

test('se marca el dato indispensable que falta', () => {
  assert.equal(completarAmbiguedad({ ...base, tipo: 'PERNO', dim_a: 0.5 }).ambiguo, 'No indica el largo.');
  assert.equal(completarAmbiguedad({ ...base, tipo: 'PERNO', dim_a: 0.5, dim_b: 3 }).ambiguo, null);
  assert.equal(completarAmbiguedad({ ...base, tipo: 'LAMINA', terminos: ['DUROCK'] }).ambiguo, 'No indica el espesor.');
  assert.equal(completarAmbiguedad({ ...base, tipo: 'DISCO FLAP', grano: 120 }).ambiguo, 'No indica el diámetro.');
  assert.equal(completarAmbiguedad({ ...base, tipo: 'TUBO', dim_a: 1, dim_b: 2, espesor: 1.5 }).ambiguo, null);
  assert.equal(completarAmbiguedad({ ...base, tipo: 'MALLA' }).ambiguo, null);
});

test('una línea que no existe en la jerarquía no se usa como filtro', () => {
  const i: Intencion = { ...base, tipo: 'MALLA', terminos: ['PANEL'], departamento: 'ACERO', linea: 'LINEA INVENTADA' };
  const plan = planBusqueda(i, ctx);
  assert.doesNotMatch(plan[0]!.sql, /p\.linea = @lin/);
  assert.match(plan[0]!.sql, /p\.departamento = @dep/);
});

test('los términos se escapan para LIKE', () => {
  const i: Intencion = { ...base, terminos: ['50%_[X]'], departamento: 'ACERO' };
  const plan = planBusqueda(i, ctx);
  assert.equal(plan[0]!.params.t0, '%50[%][_][[]X]%');
});

test('sin tipo ni términos no hay consultas', () => {
  assert.deepEqual(planBusqueda(base, ctx), []);
});

test('el vocabulario del oficio completa términos, acabado y departamento sin pisar al modelo', () => {
  const sinonimos = [
    { termino: 'track', equivalente: 'CANAL', departamento: 'CONSTRUCCION', linea: 'CONSTRUCCION LIVIANA' },
    { termino: 'galu.', equivalente: 'GALVANIZADO', departamento: null, linea: null },
    { termino: 'mil hojas', equivalente: 'DISCO FLAP', departamento: 'FERRETERIA', linea: 'DISCOS' },
  ];
  const a = expandirSinonimos({ ...base, tipo: 'GYPSUM CANAL' }, 'track de 4" calibre 22 galu.', sinonimos);
  assert.deepEqual(a.terminos, ['CANAL']);
  assert.equal(a.acabado, 'GALVANIZADO');
  assert.equal(a.departamento, 'CONSTRUCCION');
  const b = expandirSinonimos({ ...base, departamento: 'ACERO' }, 'discos mil hojas gr 120', sinonimos);
  assert.deepEqual(b.terminos, ['DISCO', 'FLAP']);
  assert.equal(b.departamento, 'ACERO');
});

test('perno y tornillo se buscan como familia', () => {
  const i: Intencion = { ...base, tipo: 'PERNO', dim_a: 0.5, unidad_dim: 'pulg', departamento: 'ACERO' };
  const estricto = planBusqueda(i, ctx)[0]!;
  assert.match(estricto.sql, /a\.tipo IN \(@tipo0, @tipo1\)/);
  assert.deepEqual([estricto.params.tipo0, estricto.params.tipo1], ['PERNO', 'TORNILLO']);
});
