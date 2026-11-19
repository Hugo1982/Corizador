import { date, entity, int, many, role, text, uuid } from '@microsoft/rayfin-core';

import { CotizacionLinea } from './CotizacionLinea.js';

/**
 * Cabecera de una cotización. `vendedor_alias` lo escribe el servidor a partir del token del usuario;
 * `owner_id` es el identificador del usuario y hace cumplir que cada quien vea solo lo suyo.
 */
@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class Cotizacion {
  @uuid() id!: string;
  @date() creada!: Date;
  @text({ max: 100 }) vendedor_alias!: string;
  @text({ optional: true, max: 300 }) origen?: string;
  @int() total_lineas!: number;
  @int() lineas_por_revisar!: number;
  @text({ max: 200 }) owner_id!: string;
  @many(() => CotizacionLinea) lineas?: CotizacionLinea[];
}
