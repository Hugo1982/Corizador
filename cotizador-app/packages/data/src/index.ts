import { Cotizacion } from './Cotizacion.js';
import { CotizacionLinea } from './CotizacionLinea.js';
import type { UniversalAppSchema } from '@rayfin-app/shared';

/**
 * Esquema de datos de la app (cotizaciones y sus renglones).
 *
 * `UniversalAppSchema` en `@rayfin-app/shared` tipa `client.data.<Entidad>`: mantenlo en sincronía con `schema`.
 * Toda entidad necesita control de acceso explícito; el acceso anónimo se rechaza al validar.
 */
export type { UniversalAppSchema };
export { Cotizacion, CotizacionLinea };

export const schema = [Cotizacion, CotizacionLinea];
