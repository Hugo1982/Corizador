/*
 * Ejecuta el pipeline de la Function en local contra Foundry y el SQL endpoint reales, con tu identidad de Azure CLI.
 * Sirve para probar listas sin desplegar la app.
 *
 * Requisitos: haber compilado las Functions (npm run -w @rayfin-app/functions build), tener
 * packages/functions/src/app-config.ts (infra/write-app-config.ps1) y sesión de az con permisos.
 *
 * Uso:
 *   node tools/run-pipeline-local.mjs --imagen ruta/a/foto.png [--imagen otra.png]
 *   node tools/run-pipeline-local.mjs --texto ruta/a/lista.txt
 *   Opciones: --out resultado.json   guarda el resultado completo
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';

const dist = new URL('../cotizador-app/packages/functions/dist/', import.meta.url);
const { APP_CONFIG } = await import(new URL('app-config.js', dist));
const { conectarSql, crearLlm } = await import(new URL('clientes.js', dist));
const { procesarLista } = await import(new URL('pipeline.js', dist));

function argumentos() {
  const args = process.argv.slice(2);
  const archivos = [];
  let out = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--imagen') {
      const ruta = args[++i];
      const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(ruta).toLowerCase()] ?? 'image/png';
      archivos.push({ tipo: 'imagen', nombre: basename(ruta), mime, contenido: readFileSync(ruta).toString('base64') });
    } else if (args[i] === '--texto') {
      const ruta = args[++i];
      archivos.push({ tipo: 'texto', nombre: basename(ruta), contenido: readFileSync(ruta, 'utf8') });
    } else if (args[i] === '--out') {
      out = args[++i];
    }
  }
  if (archivos.length === 0) throw new Error('Indica al menos --imagen o --texto.');
  return { archivos, out };
}

function token(recurso) {
  const az = process.platform === 'win32' ? 'az.cmd' : 'az';
  return execFileSync(az, ['account', 'get-access-token', '--resource', recurso, '--query', 'accessToken', '-o', 'tsv'], { encoding: 'utf8', shell: true }).trim();
}

const { archivos, out } = argumentos();
const sql = await conectarSql(token('https://database.windows.net/'), APP_CONFIG);
try {
  const r = await procesarLista(
    { archivos },
    {
      llm: crearLlm(token('https://cognitiveservices.azure.com'), APP_CONFIG),
      sql,
      deployments: { extraccion: APP_CONFIG.deploymentExtraccion, seleccion: APP_CONFIG.deploymentSeleccion },
      depurar: process.argv.includes('--depurar')
        ? (evento, datos) => {
            console.log(`\n[${evento}]`);
            if (Array.isArray(datos)) datos.forEach((d, i) => console.log(`  ${i + 1}: ${typeof d === 'string' ? d : JSON.stringify(d)}`));
            else console.log(JSON.stringify(datos));
          }
        : undefined,
    },
  );
  if (!r.ok) {
    console.error(`Error ${r.codigo}: ${r.mensaje}`);
    process.exitCode = 1;
  } else {
    for (const l of r.lineas) {
      const cant = l.cantidad ?? '?';
      console.log(`${String(l.n).padStart(2)} | ${String(cant).padStart(3)} | ${(l.sku ?? '—').padEnd(9)} | ${l.certeza.padEnd(5)} | ${l.texto_original}`);
      console.log(`     -> ${l.descripcion_catalogo ?? '(sin candidato)'} | ${l.observaciones}`);
    }
    console.log(`\nResumen: ${JSON.stringify(r.resumen)}  (${(r.duracionMs / 1000).toFixed(1)} s)`);
  }
  if (out) writeFileSync(out, JSON.stringify(r, null, 2), 'utf8');
} finally {
  await sql.cerrar();
}
