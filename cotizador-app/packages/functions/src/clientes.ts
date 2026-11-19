import sql from 'mssql';

export interface ConfigClientes {
  foundryEndpoint: string;
  foundryApiVersion: string;
  sqlServer: string;
  sqlDatabase: string;
}

export interface LlamadaLlm {
  deployment: string;
  system: string;
  user: string | Array<Record<string, unknown>>;
  schemaName: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  reasoningEffort?: 'minimal' | 'low' | 'medium' | 'high';
}

export type LlmFn = (llamada: LlamadaLlm) => Promise<unknown>;

export type ParamSql = string | number | null;
export type FilaSql = Record<string, unknown>;

export interface SqlCliente {
  consultar(texto: string, params?: Record<string, ParamSql>): Promise<FilaSql[]>;
  cerrar(): Promise<void>;
}

/** Error con un código estable y un mensaje seguro para mostrar al usuario (sin cuerpos de respuesta ni credenciales). */
export class ErrorServicio extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorServicio';
  }
}

const REINTENTOS = 3;
const ESPERA_BASE_MS = 1500;

const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Cliente de Azure AI Foundry con salida estructurada. No registra prompts ni contenido de usuario. */
export function crearLlm(token: string, cfg: Pick<ConfigClientes, 'foundryEndpoint' | 'foundryApiVersion'>): LlmFn {
  return async (llamada) => {
    const url = `${cfg.foundryEndpoint}/openai/deployments/${llamada.deployment}/chat/completions?api-version=${cfg.foundryApiVersion}`;
    const cuerpo: Record<string, unknown> = {
      messages: [
        { role: 'system', content: llamada.system },
        { role: 'user', content: llamada.user },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: llamada.schemaName, strict: true, schema: llamada.schema },
      },
      max_completion_tokens: llamada.maxTokens ?? 8000,
    };
    if (llamada.reasoningEffort) cuerpo.reasoning_effort = llamada.reasoningEffort;

    let ultimoEstado = 0;
    for (let intento = 0; intento <= REINTENTOS; intento++) {
      let respuesta: Response;
      try {
        respuesta = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(150_000),
        });
      } catch {
        if (intento === REINTENTOS) throw new ErrorServicio('FOUNDRY_RED', 'No se pudo contactar al modelo. Intenta de nuevo.');
        await dormir(ESPERA_BASE_MS * 2 ** intento);
        continue;
      }
      ultimoEstado = respuesta.status;
      if (respuesta.status === 429 || respuesta.status >= 500) {
        if (intento === REINTENTOS) break;
        const espera = Number(respuesta.headers.get('retry-after')) * 1000 || ESPERA_BASE_MS * 2 ** intento;
        await dormir(Math.min(espera, 20_000));
        continue;
      }
      if (respuesta.status === 401 || respuesta.status === 403) {
        throw new ErrorServicio('FOUNDRY_PERMISOS', 'La app no tiene permiso para usar el modelo de Foundry.');
      }
      if (!respuesta.ok) {
        throw new ErrorServicio('FOUNDRY_ERROR', `El modelo rechazó la solicitud (HTTP ${respuesta.status}).`);
      }
      const datos = (await respuesta.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const contenido = datos.choices?.[0]?.message?.content;
      if (!contenido) throw new ErrorServicio('FOUNDRY_VACIO', 'El modelo no devolvió contenido.');
      try {
        return JSON.parse(contenido) as unknown;
      } catch {
        throw new ErrorServicio('FOUNDRY_FORMATO', 'El modelo devolvió un formato inesperado.');
      }
    }
    throw new ErrorServicio('FOUNDRY_LIMITE', `El modelo no respondió a tiempo (HTTP ${ultimoEstado}). Intenta de nuevo.`);
  };
}

function tipoSql(v: ParamSql): sql.ISqlType | sql.ISqlTypeFactoryWithNoParams | sql.ISqlTypeFactoryWithLength {
  if (typeof v === 'number') return Number.isInteger(v) ? sql.Int : sql.Float;
  return sql.NVarChar(400);
}

/** Conexión al SQL analytics endpoint del Lakehouse con un token de Microsoft Entra. */
export async function conectarSql(token: string, cfg: Pick<ConfigClientes, 'sqlServer' | 'sqlDatabase'>): Promise<SqlCliente> {
  const pool = new sql.ConnectionPool({
    server: cfg.sqlServer,
    database: cfg.sqlDatabase,
    options: { encrypt: true, trustServerCertificate: false },
    authentication: { type: 'azure-active-directory-access-token', options: { token } },
    connectionTimeout: 30_000,
    requestTimeout: 30_000,
    pool: { max: 4 },
  });
  try {
    await pool.connect();
  } catch {
    throw new ErrorServicio('SQL_CONEXION', 'No se pudo conectar al catálogo (SQL endpoint del Lakehouse).');
  }
  return {
    async consultar(texto, params = {}) {
      const req = pool.request();
      for (const [nombre, valor] of Object.entries(params)) req.input(nombre, tipoSql(valor), valor);
      try {
        const res = await req.query(texto);
        return (res.recordset ?? []) as FilaSql[];
      } catch {
        throw new ErrorServicio('SQL_CONSULTA', 'Falló una consulta al catálogo.');
      }
    },
    cerrar: () => pool.close(),
  };
}
