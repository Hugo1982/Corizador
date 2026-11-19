import { AlertTriangle, Pencil, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { BuscadorSku } from '@/components/BuscadorSku';
import {
  cambiarSku,
  motivoIncompleta,
  resumirFilas,
  type Certeza,
  type FilaRevision,
} from '@/lib/cotizador';

const ESTILO_CERTEZA: Record<Certeza, string> = {
  Alta: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  Media: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  Baja: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

interface Props {
  filas: FilaRevision[];
  guardando: boolean;
  duracionSegundos: number | null;
  onCambiar: (filas: FilaRevision[]) => void;
  onGuardar: () => void;
  onDescartar: () => void;
}

export function TablaPropuesta({ filas, guardando, duracionSegundos, onCambiar, onGuardar, onDescartar }: Props) {
  const [buscando, setBuscando] = useState<FilaRevision | null>(null);
  const resumen = resumirFilas(filas);

  const actualizar = (id: number, cambios: Partial<FilaRevision>) =>
    onCambiar(filas.map((f) => (f.id === id ? { ...f, ...cambios } : f)));

  return (
    <section aria-labelledby="titulo-revision" className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="titulo-revision" className="text-base font-semibold">
          2. Revisa la propuesta
        </h2>
        <p className="text-sm text-muted-foreground">
          {resumen.total} renglones · {resumen.alta} Alta · {resumen.media} Media · {resumen.baja} Baja · {resumen.porRevisar} por revisar
          {duracionSegundos !== null ? ` · ${duracionSegundos.toFixed(0)} s` : ''}
        </p>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        El agente siempre propone el SKU más próximo y explica la diferencia. Ajusta lo que haga falta antes de guardar.
      </p>

      <div className="mt-4 overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[880px] border-collapse text-sm">
          <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Cantidad</th>
              <th className="px-3 py-2">Renglón original</th>
              <th className="px-3 py-2">Artículo propuesto</th>
              <th className="px-3 py-2">Certeza</th>
              <th className="px-3 py-2">Observaciones</th>
              <th className="px-3 py-2">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, idx) => {
              const motivo = motivoIncompleta(f);
              return (
                <tr key={f.id} className={`border-t border-border align-top ${f.revisar ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''}`}>
                  <td className="px-3 py-2 text-muted-foreground">{idx + 1}</td>
                  <td className="px-3 py-2">
                    <input
                      value={f.cantidad}
                      onChange={(e) => actualizar(f.id, { cantidad: e.target.value })}
                      inputMode="decimal"
                      aria-label={`Cantidad del renglón ${idx + 1}`}
                      aria-invalid={motivo === 'Falta la cantidad'}
                      className={`w-20 rounded-md border bg-background px-2 py-1 ${motivo === 'Falta la cantidad' ? 'border-destructive' : 'border-input'}`}
                    />
                  </td>
                  <td className="px-3 py-2">{f.texto_original}</td>
                  <td className="px-3 py-2">
                    {f.sku ? (
                      <>
                        <div>{f.descripcion_catalogo}</div>
                        <div className="text-xs text-muted-foreground">
                          SKU {f.sku}
                          {f.presentacion ? ` · ${f.presentacion}` : ''}
                        </div>
                      </>
                    ) : (
                      <span className="flex items-center gap-1 text-destructive">
                        <AlertTriangle className="size-4" aria-hidden />
                        Sin artículo: elige uno
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setBuscando(f)}
                      className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      <Pencil className="size-3" aria-hidden />
                      {f.sku ? 'Cambiar artículo' : 'Buscar artículo'}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTILO_CERTEZA[f.certeza]}`}>{f.certeza}</span>
                  </td>
                  <td className="px-3 py-2">
                    <textarea
                      value={f.observaciones}
                      onChange={(e) => actualizar(f.id, { observaciones: e.target.value })}
                      rows={2}
                      aria-label={`Observaciones del renglón ${idx + 1}`}
                      className="w-full min-w-56 rounded-md border border-input bg-background px-2 py-1 text-xs"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      aria-label={`Quitar el renglón ${idx + 1}`}
                      onClick={() => onCambiar(filas.filter((x) => x.id !== f.id))}
                      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onGuardar}
          disabled={guardando || filas.length === 0 || resumen.incompletas > 0}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          <Save className="size-4" aria-hidden />
          {guardando ? 'Guardando…' : 'Guardar cotización'}
        </button>
        <button type="button" onClick={onDescartar} disabled={guardando} className="rounded-md border border-border px-4 py-2 text-sm hover:bg-accent disabled:opacity-50">
          Descartar y empezar de nuevo
        </button>
        {resumen.incompletas > 0 && (
          <span role="status" className="text-sm text-destructive">
            {resumen.incompletas === 1 ? 'Falta completar 1 renglón' : `Faltan por completar ${resumen.incompletas} renglones`} (cantidad y artículo), o quítalos.
          </span>
        )}
      </div>

      {buscando && (
        <BuscadorSku
          textoOriginal={buscando.texto_original}
          alternativas={buscando.alternativas}
          onCerrar={() => setBuscando(null)}
          onElegir={(p) => {
            onCambiar(filas.map((f) => (f.id === buscando.id ? cambiarSku(f, p) : f)));
            setBuscando(null);
          }}
        />
      )}
    </section>
  );
}
