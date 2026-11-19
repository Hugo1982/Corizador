import { describe, expect, it } from 'vitest';

import {
  aEntradaGuardar,
  aFilas,
  aliasDeCorreo,
  cambiarSku,
  filaCompleta,
  mensajeDeError,
  parseCantidad,
  resumirFilas,
  type LineaPropuesta,
} from '@/lib/cotizador';

const linea = (extra: Partial<LineaPropuesta> = {}): LineaPropuesta => ({
  n: 1, cantidad: 7, texto_original: 'tubos 1 x 2', legible: true, sku: 'DEMO-000001', descripcion_catalogo: 'TUBO', presentacion: 'UND',
  marca: null, linea: 'TUBO INDUSTRIAL', certeza: 'Media', observaciones: '⚠️ Revisar.', revisar: true, alternativas: [], ...extra,
});

describe('parseCantidad', () => {
  it('acepta enteros, decimales y coma decimal', () => {
    expect(parseCantidad('12')).toBe(12);
    expect(parseCantidad(' 12.5 ')).toBe(12.5);
    expect(parseCantidad('12,5')).toBe(12.5);
  });
  it('rechaza vacío, cero, negativos y texto', () => {
    for (const v of ['', '0', '-3', 'abc', '1e3', '12 cajas']) expect(parseCantidad(v)).toBeNull();
  });
});

describe('filas de revisión', () => {
  it('conserva el SKU propuesto y deja la cantidad vacía si el agente no la leyó', () => {
    const [f] = aFilas([linea({ cantidad: null })]);
    expect(f!.cantidad).toBe('');
    expect(f!.skuPropuesto).toBe('DEMO-000001');
    expect(filaCompleta(f!)).toBe(false);
  });

  it('una fila necesita SKU y cantidad válidos', () => {
    const [f] = aFilas([linea()]);
    expect(filaCompleta(f!)).toBe(true);
    expect(filaCompleta({ ...f!, sku: null })).toBe(false);
    expect(filaCompleta({ ...f!, cantidad: '0' })).toBe(false);
  });

  it('cambiar el SKU deja una sola nota aunque se cambie varias veces', () => {
    const [f] = aFilas([linea()]);
    const una = cambiarSku(f!, { sku: 'DEMO-000002', descripcion: 'OTRO', presentacion: 'UND' });
    const dos = cambiarSku(una, { sku: 'DEMO-000003', descripcion: 'TERCERO', presentacion: null });
    expect(dos.sku).toBe('DEMO-000003');
    expect(dos.descripcion_catalogo).toBe('TERCERO');
    expect(dos.observaciones.match(/SKU cambiado por el vendedor/g)).toHaveLength(1);
    expect(dos.observaciones).toContain('(antes DEMO-000001)');
  });

  it('volver al SKU propuesto no agrega notas nuevas y elegir el mismo SKU no cambia nada', () => {
    const [f] = aFilas([linea()]);
    expect(cambiarSku(f!, { sku: 'DEMO-000001', descripcion: 'TUBO', presentacion: 'UND' })).toBe(f);
  });

  it('arma la entrada para guardar con cantidades numéricas y renglones numerados', () => {
    const filas = aFilas([linea({ cantidad: 7 }), linea({ n: 2, cantidad: null })]);
    filas[1]!.cantidad = '3,5';
    const entrada = aEntradaGuardar('lista.png', filas);
    expect(entrada.origen).toBe('lista.png');
    expect(entrada.lineas.map((l) => [l.n, l.cantidad])).toEqual([[1, 7], [2, 3.5]]);
  });

  it('resume por certeza y cuenta las filas incompletas', () => {
    const filas = aFilas([linea({ certeza: 'Alta', revisar: false }), linea({ certeza: 'Baja', cantidad: null }), linea()]);
    expect(resumirFilas(filas)).toEqual({ total: 3, alta: 1, media: 1, baja: 1, porRevisar: 2, incompletas: 1 });
  });
});

describe('alias y mensajes', () => {
  it('el alias es la parte local del correo', () => {
    expect(aliasDeCorreo('Maria.Lopez@Contoso.com')).toBe('maria.lopez');
    expect(aliasDeCorreo(null)).toBe('vendedor');
  });

  it('traduce los errores de red y de tiempo a mensajes comprensibles', () => {
    const red = new Error('x');
    red.name = 'NetworkError';
    expect(mensajeDeError(red)).toMatch(/conexión/);
    expect(mensajeDeError(new Error('Request timed out'))).toMatch(/tardó demasiado/);
    expect(mensajeDeError(new Error('boom'))).toContain('boom');
    expect(mensajeDeError('nada')).toMatch(/No se pudo completar/);
  });
});
