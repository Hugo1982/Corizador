import { UserDataFunctions, AudienceType, type RayfinContext } from '@microsoft/fabric-user-data-functions';
import { APP_CONFIG } from './app-config.js';
import { conectarSql, crearLlm } from './clientes.js';
import type { EntradaProcesar, ResultadoProcesar } from './dominio.js';
import { procesarLista } from './pipeline.js';

const udf = new UserDataFunctions();

/**
 * Convierte una lista (fotos, texto de un PDF) en renglones con el SKU más próximo del catálogo.
 * Usa la identidad de la app para Foundry y para el SQL endpoint del Lakehouse; no hay llaves.
 */
udf.func(
  'procesarLista',
  async (
    ctx: RayfinContext<Record<string, any>, AudienceType.Sql | AudienceType.AzureAI>,
    entrada: EntradaProcesar,
  ): Promise<ResultadoProcesar> => {
    const sql = await conectarSql(ctx.Tokens.Sql, APP_CONFIG);
    try {
      return await procesarLista(entrada, {
        llm: crearLlm(ctx.Tokens.AzureAI, APP_CONFIG),
        sql,
        deployments: { extraccion: APP_CONFIG.deploymentExtraccion, seleccion: APP_CONFIG.deploymentSeleccion },
      });
    } finally {
      await sql.cerrar();
    }
  },
  [],
);
