/*
 * Mide el pipeline con las listas sintéticas de samples/listas y sus respuestas esperadas.
 *
 * Requisitos: catálogo sintético cargado en un Lakehouse aparte (ver README) y las Functions compiladas.
 * Uso:
 *   node tools/evaluate-lists.mjs [--catalogo demo] [--solo lista_01_texto.txt] [--out docs/resultados.md]
 *
 * Solo evalúa texto e imágenes; los PDF (que se convierten en el navegador) se prueban desde la interfaz.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

import { abrirEntorno, archivoDesdeRuta } from './pipeline-local.mjs';

const args = process.argv.slice(2);
const opcion = (nombre, porDefecto) => (args.includes(nombre) ? args[args.indexOf(nombre) + 1] : porDefecto);
const catalogo = opcion('--catalogo', 'demo');
const solo = opcion('--solo', null);
const salida = opcion('--out', null);

const carpeta = new URL('../samples/listas/', import.meta.url);
const esperado = JSON.parse(readFileSync(new URL('esperado.json', carpeta), 'utf8'));
const evaluables = Object.entries(esperado).filter(([nombre]) => ['.txt', '.png', '.jpg'].includes(extname(nombre)) && (!solo || nombre === solo));

const entorno = await abrirEntorno({ catalogo });
const filasInforme = [];
const total = { renglones: 0, detectados: 0, cantidadOk: 0, skuOk: 0, alta: 0, altaOk: 0, aproximadas: 0, aproximadasMarcadas: 0, segundos: 0 };

try {
  for (const [nombre, lineas] of evaluables) {
    const ruta = new URL(nombre, carpeta);
    const r = await entorno.procesar([archivoDesdeRuta(ruta)]);
    if (!r.ok) {
      console.log(`${nombre}: ERROR ${r.codigo} ${r.mensaje}`);
      continue;
    }
    const m = { renglones: lineas.length, detectados: r.lineas.length, cantidadOk: 0, skuOk: 0, alta: 0, altaOk: 0, aproximadas: 0, aproximadasMarcadas: 0 };
    console.log(`\n== ${nombre}: ${r.lineas.length} detectados de ${lineas.length} esperados (${(r.duracionMs / 1000).toFixed(0)} s)`);
    lineas.forEach((esp, i) => {
      const obt = r.lineas[i];
      if (!obt) return console.log(`  ${String(i + 1).padStart(2)} FALTA   ${esp.texto}`);
      const cantOk = Number(obt.cantidad) === esp.cantidad;
      const skuOk = esp.skus.includes(obt.sku);
      m.cantidadOk += cantOk ? 1 : 0;
      m.skuOk += skuOk ? 1 : 0;
      if (obt.certeza === 'Alta') { m.alta++; m.altaOk += skuOk ? 1 : 0; }
      if (esp.aproximada) { m.aproximadas++; m.aproximadasMarcadas += obt.certeza !== 'Alta' ? 1 : 0; }
      const marca = skuOk && cantOk ? 'ok     ' : skuOk ? 'cant   ' : 'SKU    ';
      if (!(skuOk && cantOk)) console.log(`  ${String(i + 1).padStart(2)} ${marca} ${esp.texto}\n        esperado ${esp.skus.join(' | ')} cant ${esp.cantidad}\n        obtenido ${obt.sku} (${obt.certeza}) cant ${obt.cantidad} · ${obt.descripcion_catalogo}`);
    });
    for (const k of Object.keys(m)) total[k] += m[k];
    total.segundos += r.duracionMs / 1000;
    filasInforme.push({ nombre, ...m, segundos: r.duracionMs / 1000 });
  }
} finally {
  await entorno.cerrar();
}

const pct = (a, b) => (b === 0 ? '—' : `${Math.round((100 * a) / b)} %`);
console.log('\n== Resumen');
console.log(`Renglones: ${total.renglones} · detectados ${pct(total.detectados, total.renglones)} · cantidad ok ${pct(total.cantidadOk, total.renglones)} · SKU correcto ${pct(total.skuOk, total.renglones)}`);
console.log(`Certeza Alta: ${total.alta} renglones, ${pct(total.altaOk, total.alta)} correctos · aproximadas marcadas para revisar: ${pct(total.aproximadasMarcadas, total.aproximadas)}`);

if (salida) {
  const hoy = new Date().toISOString().slice(0, 10);
  const lineasMd = [
    '# Resultados con listas sintéticas',
    '',
    `Generado con \`node tools/evaluate-lists.mjs\` el ${hoy} contra el catálogo sintético. Los modelos no son deterministas: una nueva corrida puede variar unos puntos.`,
    '',
    '| Lista | Renglones | Detectados | Cantidad correcta | SKU correcto | Certeza Alta | Alta correcta | Segundos |',
    '|---|---|---|---|---|---|---|---|',
    ...filasInforme.map((f) => `| ${f.nombre} | ${f.renglones} | ${f.detectados} | ${pct(f.cantidadOk, f.renglones)} | ${pct(f.skuOk, f.renglones)} | ${f.alta} | ${pct(f.altaOk, f.alta)} | ${f.segundos.toFixed(0)} |`),
    `| **Total** | ${total.renglones} | ${total.detectados} | ${pct(total.cantidadOk, total.renglones)} | ${pct(total.skuOk, total.renglones)} | ${total.alta} | ${pct(total.altaOk, total.alta)} | ${total.segundos.toFixed(0)} |`,
    '',
    `Renglones con medida o calibre que no existe en el catálogo (aproximados): ${total.aproximadasMarcadas} de ${total.aproximadas} quedaron marcados para revisión.`,
    '',
  ];
  writeFileSync(salida, lineasMd.join('\n'), 'utf8');
  console.log(`Informe escrito en ${salida}`);
}
