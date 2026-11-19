/**
 * Function schema types for RayfinClient.
 *
 * AUTO-GENERATED — do not edit manually.
 * Re-generated automatically when function source files change.
 *
 * If this file is not updating automatically, run:
 *   rayfin dev functions apply
 *
 * The schema is a closed object type: only the function names listed
 * below are accepted by RayfinClient.functions.<name>.invoke(...).
 * Adding, renaming, or changing the signature of a udf.func() call
 * regenerates this file and surfaces type errors at every consumer.
 *
 * IMPORTANT: This file must NOT import any Node.js packages — it is
 * resolved by the frontend app's TypeScript compiler.
 */

export type AppFunctionsSchema = {
  procesarLista: {
    input: { entrada: { archivos: { tipo: 'imagen' | 'texto'; nombre?: undefined | string; mime?: undefined | string; contenido: string }[] } };
    output: { ok: boolean; codigo: string; mensaje: string; lineas: { n: number; cantidad: null | number; texto_original: string; legible: boolean; sku: null | string; descripcion_catalogo: null | string; presentacion: null | string; marca: null | string; linea: null | string; certeza: 'Alta' | 'Media' | 'Baja'; observaciones: string; revisar: boolean; alternativas: { sku: string; descripcion: string }[] }[]; resumen: { total: number; alta: number; media: number; baja: number; sinSku: number; revisar: number }; duracionMs: number };
  };
  guardarCotizacion: {
    input: { entrada: { origen: string; lineas: { n: number; sku: null | string; cantidad: number; observaciones: string; texto_original: string; descripcion_catalogo: null | string; certeza: 'Alta' | 'Media' | 'Baja' }[] } };
    output: { ok: boolean; codigo: string; mensaje: string; cotizacionId: string; vendedor_alias: string; lineasGuardadas: number };
  };
  buscarProductos: {
    input: { consulta: string };
    output: { ok: boolean; mensaje: string; productos: { sku: string; descripcion: string; presentacion: null | string; marca: null | string; linea: string }[] };
  };
};
