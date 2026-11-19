import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

export type ResultadoProcesar = AppFunctionsSchema['procesarLista']['output'];
export type LineaPropuesta = ResultadoProcesar['lineas'][number];
export type ArchivoEntrada = AppFunctionsSchema['procesarLista']['input']['entrada']['archivos'][number];
export type EntradaGuardar = AppFunctionsSchema['guardarCotizacion']['input']['entrada'];
export type ProductoEncontrado = AppFunctionsSchema['buscarProductos']['output']['productos'][number];
export type Certeza = LineaPropuesta['certeza'];

/** Un renglón en pantalla: lo que propuso el agente más lo que el vendedor ajusta. */
export interface FilaRevision {
  id: number;
  n: number;
  cantidad: string;
  texto_original: string;
  sku: string | null;
  descripcion_catalogo: string | null;
  presentacion: string | null;
  certeza: Certeza;
  observaciones: string;
  revisar: boolean;
  alternativas: LineaPropuesta['alternativas'];
  /** SKU propuesto originalmente; sirve para anotar el cambio del vendedor. */
  skuPropuesto: string | null;
}

export function aFilas(lineas: LineaPropuesta[]): FilaRevision[] {
  return lineas.map((l, idx) => ({
    id: idx + 1,
    n: l.n,
    cantidad: l.cantidad === null ? '' : String(l.cantidad),
    texto_original: l.texto_original,
    sku: l.sku,
    descripcion_catalogo: l.descripcion_catalogo,
    presentacion: l.presentacion,
    certeza: l.certeza,
    observaciones: l.observaciones,
    revisar: l.revisar,
    alternativas: l.alternativas,
    skuPropuesto: l.sku,
  }));
}

/** Acepta "12", "12.5" o "12,5". Devuelve null si no es un número positivo. */
export function parseCantidad(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && Number.isFinite(n) ? n : null;
}

export function filaCompleta(f: FilaRevision): boolean {
  return f.sku !== null && parseCantidad(f.cantidad) !== null;
}

export function motivoIncompleta(f: FilaRevision): string | null {
  if (f.sku === null) return 'Falta el SKU';
  if (parseCantidad(f.cantidad) === null) return 'Falta la cantidad';
  return null;
}

export function cambiarSku(f: FilaRevision, producto: { sku: string; descripcion: string; presentacion: string | null }): FilaRevision {
  if (producto.sku === f.sku) return f;
  const nota = f.skuPropuesto && f.skuPropuesto !== producto.sku ? ` SKU cambiado por el vendedor (antes ${f.skuPropuesto}).` : ' SKU elegido por el vendedor.';
  const sinNotaPrevia = f.observaciones.replace(/ ?SKU (cambiado por el vendedor \(antes [^)]*\)|elegido por el vendedor)\./g, '').trim();
  return {
    ...f,
    sku: producto.sku,
    descripcion_catalogo: producto.descripcion,
    presentacion: producto.presentacion,
    observaciones: `${sinNotaPrevia}${nota}`.trim(),
  };
}

export function aEntradaGuardar(origen: string, filas: FilaRevision[]): EntradaGuardar {
  return {
    origen,
    lineas: filas.map((f, idx) => ({
      n: idx + 1,
      sku: f.sku,
      cantidad: parseCantidad(f.cantidad) ?? 0,
      observaciones: f.observaciones,
      texto_original: f.texto_original,
      descripcion_catalogo: f.descripcion_catalogo,
      certeza: f.certeza,
    })),
  };
}

export interface ResumenFilas {
  total: number;
  alta: number;
  media: number;
  baja: number;
  porRevisar: number;
  incompletas: number;
}

export function resumirFilas(filas: FilaRevision[]): ResumenFilas {
  return {
    total: filas.length,
    alta: filas.filter((f) => f.certeza === 'Alta').length,
    media: filas.filter((f) => f.certeza === 'Media').length,
    baja: filas.filter((f) => f.certeza === 'Baja').length,
    porRevisar: filas.filter((f) => f.revisar).length,
    incompletas: filas.filter((f) => !filaCompleta(f)).length,
  };
}

export function aliasDeCorreo(email: string | null | undefined): string {
  const local = String(email ?? '').split('@')[0]?.toLowerCase().replace(/[^a-z0-9._-]/g, '') ?? '';
  return local || 'vendedor';
}

/** Mensaje comprensible para el usuario a partir de un error del cliente de Rayfin. */
export function mensajeDeError(e: unknown): string {
  const nombre = e instanceof Error ? e.name : '';
  const mensaje = e instanceof Error ? e.message : '';
  if (nombre === 'NetworkError') return 'No hay conexión con el servicio. Revisa tu red e intenta de nuevo.';
  if (/timeout|timed out|abort/i.test(`${nombre} ${mensaje}`)) return 'La lista tardó demasiado en procesarse. Prueba con una imagen más pequeña o menos páginas.';
  return mensaje ? `No se pudo completar la operación: ${mensaje}` : 'No se pudo completar la operación. Intenta de nuevo.';
}
