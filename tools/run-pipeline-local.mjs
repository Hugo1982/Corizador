/*
 * Ejecuta el pipeline de la Function en local contra Foundry y el SQL endpoint reales.
 * Sirve para probar listas sin desplegar la app.
 *
 * Requisitos: haber compilado las Functions (npm run -w @rayfin-app/functions build), tener
 * packages/functions/src/app-config.ts (infra/write-app-config.ps1) y sesión de az con permisos.
 *
 * Uso:
 *   node tools/run-pipeline-local.mjs --imagen ruta/a/foto.png [--imagen otra.png]
 *   node tools/run-pipeline-local.mjs --texto ruta/a/lista.txt
 *   Opciones: --catalogo demo   usa el Lakehouse con el catálogo sintético
 *             --depurar         imprime lecturas, intenciones y candidatos
 *             --out resultado.json   guarda el resultado completo
 */
import { writeFileSync } from 'node:fs';

import { abrirEntorno, archivoDesdeRuta } from './pipeline-local.mjs';

const args = process.argv.slice(2);
const archivos = [];
let out = null;
let catalogo = 'real';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--imagen' || args[i] === '--texto') archivos.push(archivoDesdeRuta(args[++i]));
  else if (args[i] === '--out') out = args[++i];
  else if (args[i] === '--catalogo') catalogo = args[++i];
}
if (archivos.length === 0) throw new Error('Indica al menos --imagen o --texto.');

const entorno = await abrirEntorno({ catalogo, depurar: args.includes('--depurar') });
try {
  const r = await entorno.procesar(archivos);
  if (!r.ok) {
    console.error(`Error ${r.codigo}: ${r.mensaje}`);
    process.exitCode = 1;
  } else {
    for (const l of r.lineas) {
      const cant = l.cantidad ?? '?';
      console.log(`${String(l.n).padStart(2)} | ${String(cant).padStart(3)} | ${(l.sku ?? '—').padEnd(11)} | ${l.certeza.padEnd(5)} | ${l.texto_original}`);
      console.log(`     -> ${l.descripcion_catalogo ?? '(sin candidato)'} | ${l.observaciones}`);
    }
    console.log(`\nResumen: ${JSON.stringify(r.resumen)}  (${(r.duracionMs / 1000).toFixed(1)} s)`);
  }
  if (out) writeFileSync(out, JSON.stringify(r, null, 2), 'utf8');
} finally {
  await entorno.cerrar();
}
