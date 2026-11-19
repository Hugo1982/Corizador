import { UserDataFunctions, AudienceType, type RayfinContext } from '@microsoft/fabric-user-data-functions';
import type { UniversalAppSchema } from '@rayfin-app/shared';
import { APP_CONFIG } from './app-config.js';
import { buscarPorTexto } from './catalogo.js';
import { conectarSql, crearLlm } from './clientes.js';
import { guardarCotizacion, type DatosCotizaciones } from './cotizaciones.js';
import type {
  BuscarProductosResultado,
  EntradaProcesar,
  GuardarCotizacionEntrada,
  GuardarCotizacionResultado,
  ResultadoProcesar,
} from './dominio.js';
import { procesarLista } from './pipeline.js';

const udf = new UserDataFunctions();

/**
 * Convierte una lista (fotos, texto de un PDF) en renglones con el SKU más próximo del catálogo.
 * Usa la identidad de la app para Foundry y para el SQL endpoint del Lakehouse; no hay llaves.
 */
udf.func(
  'procesarLista',
  async (
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Sql | AudienceType.AzureAI>,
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

/**
 * Guarda la cotización revisada por el vendedor. El alias y el dueño salen del token del usuario, no del navegador,
 * y cada SKU se valida contra el catálogo.
 */
udf.func(
  'guardarCotizacion',
  async (
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Sql>,
    entrada: GuardarCotizacionEntrada,
  ): Promise<GuardarCotizacionResultado> => {
    const sql = await conectarSql(ctx.Tokens.Sql, APP_CONFIG);
    try {
      return await guardarCotizacion(
        entrada,
        { ownerId: ctx.user.id, email: ctx.getClaims().email },
        { data: ctx.getDataClient() as unknown as DatosCotizaciones, sql },
      );
    } finally {
      await sql.cerrar();
    }
  },
  [],
);

/** Búsqueda manual en el catálogo para cambiar el SKU propuesto de un renglón. */
udf.func(
  'buscarProductos',
  async (
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Sql>,
    consulta: string,
  ): Promise<BuscarProductosResultado> => {
    const texto = String(consulta ?? '').trim().slice(0, 100);
    if (texto.length < 2) return { ok: false, mensaje: 'Escribe al menos 2 caracteres.', productos: [] };
    const sql = await conectarSql(ctx.Tokens.Sql, APP_CONFIG);
    try {
      return { ok: true, mensaje: '', productos: await buscarPorTexto(sql, texto) };
    } catch {
      return { ok: false, mensaje: 'No se pudo consultar el catálogo.', productos: [] };
    } finally {
      await sql.cerrar();
    }
  },
  [],
);
