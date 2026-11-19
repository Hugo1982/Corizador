/*
 * Utilidades para ejecutar el pipeline de las Functions en local (Foundry y SQL endpoint reales, con tu identidad de Azure CLI).
 * Las usan tools/run-pipeline-local.mjs y tools/evaluate-lists.mjs.
 *
 * catalogo 'real'  -> el Lakehouse de packages/functions/src/app-config.ts
 * catalogo 'demo'  -> el Lakehouse creado con: pwsh infra/workspace.ps1 -LakehouseName lh_catalogo_demo -StateKey demo
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = new URL('../cotizador-app/packages/functions/dist/', import.meta.url);

export function token(recurso) {
  const az = process.platform === 'win32' ? 'az.cmd' : 'az';
  return execFileSync(az, ['account', 'get-access-token', '--resource', recurso, '--query', 'accessToken', '-o', 'tsv'], {
    encoding: 'utf8',
    shell: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

/** Convierte una ruta (imagen o texto) en el formato de archivo que espera la Function. */
export function archivoDesdeRuta(rutaOUrl) {
  const ruta = rutaOUrl instanceof URL ? fileURLToPath(rutaOUrl) : rutaOUrl;
  const ext = extname(ruta).toLowerCase();
  if (MIME[ext]) return { tipo: 'imagen', nombre: basename(ruta), mime: MIME[ext], contenido: readFileSync(ruta).toString('base64') };
  return { tipo: 'texto', nombre: basename(ruta), contenido: readFileSync(ruta, 'utf8') };
}

export async function abrirEntorno({ catalogo = 'real', depurar = false } = {}) {
  const { APP_CONFIG } = await import(new URL('app-config.js', dist));
  const { conectarSql, crearLlm } = await import(new URL('clientes.js', dist));
  const { procesarLista } = await import(new URL('pipeline.js', dist));

  let cfg = { ...APP_CONFIG };
  if (catalogo === 'demo') {
    const estado = JSON.parse(readFileSync(new URL('../.local/state.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
    if (!estado.demo) throw new Error("No hay catálogo demo. Ejecuta: pwsh infra/workspace.ps1 -LakehouseName lh_catalogo_demo -StateKey demo");
    cfg = { ...cfg, sqlServer: estado.demo.sqlServer, sqlDatabase: estado.demo.lakehouseName };
  }

  const sql = await conectarSql(token('https://database.windows.net/'), cfg);
  const deps = {
    llm: crearLlm(token('https://cognitiveservices.azure.com'), cfg),
    sql,
    deployments: { extraccion: cfg.deploymentExtraccion, seleccion: cfg.deploymentSeleccion },
    depurar: depurar
      ? (evento, datos) => {
          console.log(`\n[${evento}]`);
          if (Array.isArray(datos)) datos.forEach((d, i) => console.log(`  ${i + 1}: ${typeof d === 'string' ? d : JSON.stringify(d)}`));
          else console.log(JSON.stringify(datos));
        }
      : undefined,
  };
  return { procesar: (archivos) => procesarLista({ archivos }, deps), cerrar: () => sql.cerrar() };
}
