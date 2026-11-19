import { ChevronDown, ChevronRight, FileClock, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { mensajeDeError } from '@/lib/cotizador';
import { getRayfinClient } from '@/lib/rayfin-client';

interface Cabecera {
  id: string;
  creada: Date | string;
  vendedor_alias: string;
  origen?: string | null;
  total_lineas: number;
  lineas_por_revisar: number;
}

interface Renglon {
  id: string;
  linea_no: number;
  sku?: string | null;
  cantidad: number;
  vendedor_alias: string;
  observaciones?: string | null;
  descripcion_original: string;
  descripcion_catalogo?: string | null;
  certeza: string;
}

const formatoFecha = (v: Date | string) =>
  new Date(v).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });

export function Historial({ version }: { version: number }) {
  const [cotizaciones, setCotizaciones] = useState<Cabecera[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [renglones, setRenglones] = useState<Record<string, Renglon[]>>({});
  const [cargandoDetalle, setCargandoDetalle] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const client = await getRayfinClient();
        const pagina = await client.data.Cotizacion.select([
          'id', 'creada', 'vendedor_alias', 'origen', 'total_lineas', 'lineas_por_revisar',
        ])
          .orderBy({ creada: 'desc' })
          .first(25)
          .executePaginated();
        if (vigente) setCotizaciones(pagina.items as Cabecera[]);
      } catch (e) {
        if (vigente) setError(mensajeDeError(e));
      }
    })();
    return () => {
      vigente = false;
    };
  }, [version]);

  const alternar = useCallback(
    async (id: string) => {
      if (abierta === id) {
        setAbierta(null);
        return;
      }
      setAbierta(id);
      if (renglones[id]) return;
      setCargandoDetalle(id);
      try {
        const client = await getRayfinClient();
        const filas = await client.data.CotizacionLinea.select([
          'id', 'linea_no', 'sku', 'cantidad', 'vendedor_alias', 'observaciones', 'descripcion_original', 'descripcion_catalogo', 'certeza',
        ])
          .where({ cotizacion_id: { eq: id } })
          .orderBy({ linea_no: 'asc' })
          .execute();
        setRenglones((r) => ({ ...r, [id]: filas as Renglon[] }));
      } catch (e) {
        setError(mensajeDeError(e));
      } finally {
        setCargandoDetalle(null);
      }
    },
    [abierta, renglones],
  );

  return (
    <section aria-labelledby="titulo-historial" className="card animate-fade-up p-6">
      <h2 id="titulo-historial" className="text-[17px] font-semibold tracking-tight">
        Mis cotizaciones
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Solo ves las que guardaste tú. La seguridad por usuario la hace cumplir el servidor.</p>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {cotizaciones === null && !error && (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Cargando…
        </p>
      )}
      {cotizaciones?.length === 0 && (
        <div className="mt-5 flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong bg-secondary/60 px-4 py-10 text-center">
          <FileClock className="size-8 text-faint" aria-hidden />
          <p className="text-sm text-muted-foreground">Todavía no has guardado cotizaciones.</p>
        </div>
      )}

      <ul className="mt-4 space-y-2">
        {cotizaciones?.map((c) => (
          <li key={c.id} className="overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-elev">
            <button
              type="button"
              onClick={() => alternar(c.id)}
              aria-expanded={abierta === c.id}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 bg-secondary px-4 py-2.5 text-left transition-colors hover:bg-accent"
            >
              {abierta === c.id ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
              <span className="text-sm font-semibold">{formatoFecha(c.creada)}</span>
              <span className="text-sm text-muted-foreground">
                {c.total_lineas} renglones · {c.lineas_por_revisar} revisados · {c.origen ?? 'sin origen'} · {c.vendedor_alias}
              </span>
            </button>
            {abierta === c.id && (
              <div className="border-t border-border px-4 py-3">
                {cargandoDetalle === c.id && <Loader2 className="size-4 animate-spin" aria-label="Cargando renglones" />}
                {renglones[c.id] && (
                  <table className="w-full text-xs">
                    <thead className="text-left text-[11px] uppercase tracking-[0.03em] text-muted-foreground">
                      <tr>
                        <th className="py-1 pr-3">SKU</th>
                        <th className="py-1 pr-3">Cantidad</th>
                        <th className="py-1 pr-3">Vendedor</th>
                        <th className="py-1 pr-3">Observaciones</th>
                        <th className="py-1">Renglón original</th>
                      </tr>
                    </thead>
                    <tbody>
                      {renglones[c.id]!.map((r) => (
                        <tr key={r.id} className="border-t border-border align-top hover:bg-accent/60">
                          <td className="py-1.5 pr-3 font-mono text-link">{r.sku ?? '—'}</td>
                          <td className="py-1 pr-3">{r.cantidad}</td>
                          <td className="py-1 pr-3">{r.vendedor_alias}</td>
                          <td className="py-1 pr-3">{r.observaciones ?? ''}</td>
                          <td className="py-1">{r.descripcion_original}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
