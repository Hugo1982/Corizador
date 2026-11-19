/**
 * Contratos seguros para el navegador, compartidos por el paquete de datos y el frontend.
 *
 * Mantén cada forma alineada con su entidad decorada en `@rayfin-app/data`. Este paquete debe ser isomórfico:
 * no importes aquí las clases decoradas.
 */
export interface CotizacionRecord {
  id: string;
  creada: Date;
  vendedor_alias: string;
  origen?: string | null;
  total_lineas: number;
  lineas_por_revisar: number;
  owner_id: string;
}

export interface CotizacionLineaRecord {
  id: string;
  cotizacion_id: string;
  linea_no: number;
  sku?: string | null;
  cantidad: number;
  vendedor_alias: string;
  observaciones?: string | null;
  descripcion_original: string;
  descripcion_catalogo?: string | null;
  certeza: string;
  creada: Date;
  owner_id: string;
}

export type UniversalAppSchema = {
  Cotizacion: CotizacionRecord;
  CotizacionLinea: CotizacionLineaRecord;
};
