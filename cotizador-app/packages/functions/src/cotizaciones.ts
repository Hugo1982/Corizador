import { skusExistentes } from './catalogo.js';
import type { SqlCliente } from './clientes.js';
import type { Certeza, GuardarCotizacionEntrada, GuardarCotizacionResultado, LineaAGuardar } from './dominio.js';

const CERTEZAS: readonly Certeza[] = ['Alta', 'Media', 'Baja'];
export const MAX_LINEAS_GUARDAR = 200;

/** Subconjunto del cliente de datos de Rayfin que usa esta función (permite probarla sin red). */
export interface DatosCotizaciones {
  Cotizacion: {
    create(valores: Record<string, unknown>): Promise<{ id: string }>;
    delete(filtro: Record<string, unknown>): Promise<unknown>;
  };
  CotizacionLinea: {
    create(valores: Record<string, unknown>): Promise<unknown>;
  };
}

export interface IdentidadVendedor {
  /** Identificador estable del usuario (claim sub); es el dueño de los registros. */
  ownerId: string;
  /** Correo del token ya validado; de él sale el alias. */
  email: string;
}

/** Alias del vendedor: la parte local del correo, en minúsculas y con caracteres seguros. */
export function aliasDesdeCorreo(email: string | undefined | null): string {
  const local = String(email ?? '').split('@')[0] ?? '';
  const limpio = local.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 100);
  return limpio || 'desconocido';
}

export type ValidacionLineas = { ok: true; lineas: LineaAGuardar[] } | { ok: false; mensaje: string };

export function validarLineas(entrada: GuardarCotizacionEntrada): ValidacionLineas {
  if (!entrada || !Array.isArray(entrada.lineas) || entrada.lineas.length === 0) return { ok: false, mensaje: 'No hay renglones para guardar.' };
  if (entrada.lineas.length > MAX_LINEAS_GUARDAR) return { ok: false, mensaje: `Máximo ${MAX_LINEAS_GUARDAR} renglones por cotización.` };
  const lineas: LineaAGuardar[] = [];
  for (const [idx, l] of entrada.lineas.entries()) {
    const pos = idx + 1;
    if (typeof l.cantidad !== 'number' || !Number.isFinite(l.cantidad) || l.cantidad <= 0) {
      return { ok: false, mensaje: `El renglón ${pos} no tiene una cantidad válida.` };
    }
    if (l.sku !== null && (typeof l.sku !== 'string' || l.sku.trim() === '' || l.sku.length > 50)) {
      return { ok: false, mensaje: `El SKU del renglón ${pos} no es válido.` };
    }
    if (!CERTEZAS.includes(l.certeza)) return { ok: false, mensaje: `La certeza del renglón ${pos} no es válida.` };
    lineas.push({
      n: pos,
      sku: l.sku === null ? null : l.sku.trim(),
      cantidad: l.cantidad,
      observaciones: String(l.observaciones ?? '').trim().slice(0, 1500),
      texto_original: String(l.texto_original ?? '').trim().slice(0, 500) || '(sin texto)',
      descripcion_catalogo: l.descripcion_catalogo ? String(l.descripcion_catalogo).slice(0, 400) : null,
      certeza: l.certeza,
    });
  }
  return { ok: true, lineas };
}

const resultado = (parcial: Partial<GuardarCotizacionResultado> & Pick<GuardarCotizacionResultado, 'ok' | 'codigo' | 'mensaje'>): GuardarCotizacionResultado => ({
  cotizacionId: '', vendedor_alias: '', lineasGuardadas: 0, ...parcial,
});

/**
 * Guarda la cotización y sus renglones con la identidad del llamador. El alias y el dueño los fija el servidor:
 * lo que mande el navegador no cuenta. Valida que cada SKU exista en el catálogo.
 */
export async function guardarCotizacion(
  entrada: GuardarCotizacionEntrada,
  identidad: IdentidadVendedor,
  deps: { data: DatosCotizaciones; sql: SqlCliente; ahora?: () => Date },
): Promise<GuardarCotizacionResultado> {
  const validacion = validarLineas(entrada);
  if (!validacion.ok) return resultado({ ok: false, codigo: 'ENTRADA_INVALIDA', mensaje: validacion.mensaje });
  const { lineas } = validacion;

  const skus = lineas.flatMap((l) => (l.sku ? [l.sku] : []));
  const existentes = await skusExistentes(deps.sql, skus);
  const desconocidos = [...new Set(skus.filter((s) => !existentes.has(s)))];
  if (desconocidos.length > 0) {
    return resultado({ ok: false, codigo: 'SKU_DESCONOCIDO', mensaje: `Estos SKU no existen en el catálogo: ${desconocidos.slice(0, 5).join(', ')}.` });
  }

  const alias = aliasDesdeCorreo(identidad.email);
  const ahora = (deps.ahora ?? (() => new Date()))();
  const cabecera = await deps.data.Cotizacion.create({
    creada: ahora,
    vendedor_alias: alias,
    origen: String(entrada.origen ?? '').slice(0, 300) || 'sin origen',
    total_lineas: lineas.length,
    lineas_por_revisar: lineas.filter((l) => l.certeza !== 'Alta' || l.observaciones.includes('⚠️')).length,
    owner_id: identidad.ownerId,
  });

  let guardadas = 0;
  try {
    for (const l of lineas) {
      await deps.data.CotizacionLinea.create({
        cotizacion: { id: cabecera.id },
        linea_no: l.n,
        sku: l.sku ?? undefined,
        cantidad: l.cantidad,
        vendedor_alias: alias,
        observaciones: l.observaciones || undefined,
        descripcion_original: l.texto_original,
        descripcion_catalogo: l.descripcion_catalogo ?? undefined,
        certeza: l.certeza,
        creada: ahora,
        owner_id: identidad.ownerId,
      });
      guardadas++;
    }
  } catch {
    await deps.data.Cotizacion.delete({ id: { eq: cabecera.id } }).catch(() => undefined);
    return resultado({ ok: false, codigo: 'ERROR_AL_GUARDAR', mensaje: 'No se pudo guardar la cotización completa. No se guardó nada; intenta de nuevo.' });
  }

  return resultado({ ok: true, codigo: 'OK', mensaje: '', cotizacionId: cabecera.id, vendedor_alias: alias, lineasGuardadas: guardadas });
}
