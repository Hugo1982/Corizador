import { date, decimal, entity, int, one, role, text, uuid } from '@microsoft/rayfin-core';

import { Cotizacion } from './Cotizacion.js';

/**
 * Un renglón de cotización: SKU, cantidad, alias del vendedor y observaciones (más campos de auditoría).
 * Cada usuario solo ve y modifica sus propios renglones; el servidor lo hace cumplir.
 */
@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class CotizacionLinea {
  @uuid() id!: string;
  @one(() => Cotizacion) cotizacion!: Cotizacion;
  @int() linea_no!: number;
  @text({ optional: true, max: 50 }) sku?: string;
  @decimal() cantidad!: number;
  @text({ max: 100 }) vendedor_alias!: string;
  @text({ optional: true, max: 1500 }) observaciones?: string;
  @text({ max: 500 }) descripcion_original!: string;
  @text({ optional: true, max: 400 }) descripcion_catalogo?: string;
  @text({ max: 10 }) certeza!: string;
  @date() creada!: Date;
  @text({ max: 200 }) owner_id!: string;
}
