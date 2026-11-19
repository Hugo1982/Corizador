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
  Alta: 'bg-ok/15 text-ok',
  Media: 'bg-mid/15 text-mid',
  Baja: 'bg-hi/15 text-hi',
};

interface Props {
  filas: FilaRevision[];
  guardando: boolean;
  duracionSegundos: number | null;
  onCambiar: (filas: FilaRevision[]) => void;
  onGuardar: () => void;
  onDescartar: () => void;
}

function Kpi({ etiqueta, valor, nota, tono }: { etiqueta: string; valor: string; nota?: string; tono?: 'ok' | 'mid' }) {
  return (
    <div className="card px-4 py-3">
      <div className="eyebrow">{etiqueta}</div>
      <div
        className={`mt-1 font-numeric text-[26px] font-bold leading-[1.1] tabular-nums ${
          tono === 'ok' ? 'text-ok' : tono === 'mid' ? 'text-mid' : 'text-foreground'
        }`}
      >
        {valor}
      </div>
      {nota && <div className="mt-1 text-xs text-muted-foreground">{nota}</div>}
    </div>
  );
}

export function TablaPropuesta({ filas, guardando, duracionSegundos, onCambiar, onGuardar, onDescartar }: Props) {
  const [buscando, setBuscando] = useState<FilaRevision | null>(null);
  const resumen = resumirFilas(filas);
  const porcentajeAlta = resumen.total > 0 ? Math.round((resumen.alta / resumen.total) * 100) : 0;

  const actualizar = (id: number, cambios: Partial<FilaRevision>) =>
    onCambiar(filas.map((f) => (f.id === id ? { ...f, ...cambios } : f)));

  return (
    <section aria-labelledby="titulo-revision" className="space-y-4 animate-fade-up">
      <div className="card p-6">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 id="titulo-revision" className="text-[17px] font-semibold tracking-tight">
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

        <div role="group" aria-label="Indicadores de la propuesta" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi etiqueta="Renglones leídos" valor={String(resumen.total)} nota="detectados en la lista" />
          <Kpi etiqueta="Coincidencia exacta" valor={`${porcentajeAlta}%`} nota="certeza alta" tono="ok" />
          <Kpi etiqueta="Pendientes de confirmar" valor={String(resumen.porRevisar)} nota="marcados en ámbar" tono={resumen.porRevisar > 0 ? 'mid' : 'ok'} />
          <Kpi etiqueta="Tiempo del agente" valor={duracionSegundos !== null ? `${duracionSegundos.toFixed(0)} s` : '—'} nota="lectura y búsqueda" />
        </div>

        {resumen.total > 0 && (
          <div aria-hidden className="mt-4">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-muted ring-1 ring-border">
              <div className="bg-ok transition-[width] duration-700" style={{ width: `${(resumen.alta / resumen.total) * 100}%` }} />
              <div className="bg-mid transition-[width] duration-700" style={{ width: `${(resumen.media / resumen.total) * 100}%` }} />
              <div className="bg-hi transition-[width] duration-700" style={{ width: `${(resumen.baja / resumen.total) * 100}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-[3px] bg-ok" />Alta</span>
              <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-[3px] bg-mid" />Media</span>
              <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-[3px] bg-hi" />Baja</span>
            </div>
          </div>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full min-w-[920px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-left text-[11px] uppercase tracking-[0.03em] text-muted-foreground">
              <tr className="border-b-2 border-border-strong">
                <th className="px-3 py-2.5 font-semibold">#</th>
                <th className="px-3 py-2.5 font-semibold">Cantidad</th>
                <th className="px-3 py-2.5 font-semibold">Renglón original</th>
                <th className="px-3 py-2.5 font-semibold">Artículo propuesto</th>
                <th className="px-3 py-2.5 font-semibold">Certeza</th>
                <th className="px-3 py-2.5 font-semibold">Observaciones</th>
                <th className="px-3 py-2.5 font-semibold">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, idx) => {
                const motivo = motivoIncompleta(f);
                return (
                  <tr
                    key={f.id}
                    className={`border-b border-border align-top transition-colors hover:bg-accent/60 ${
                      f.revisar ? 'bg-mid/[0.06] shadow-[inset_3px_0_0_var(--color-mid)]' : ''
                    }`}
                  >
                    <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <input
                        value={f.cantidad}
                        onChange={(e) => actualizar(f.id, { cantidad: e.target.value })}
                        inputMode="decimal"
                        aria-label={`Cantidad del renglón ${idx + 1}`}
                        aria-invalid={motivo === 'Falta la cantidad'}
                        className={`field w-20 px-2 py-1 text-right tabular-nums ${motivo === 'Falta la cantidad' ? 'border-destructive' : ''}`}
                      />
                    </td>
                    <td className="px-3 py-2.5">{f.texto_original}</td>
                    <td className="px-3 py-2.5">
                      {f.sku ? (
                        <>
                          <div className="font-medium">{f.descripcion_catalogo}</div>
                          <div className="mt-0.5 font-mono text-xs text-muted-foreground">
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
                        className="mt-1 inline-flex items-center gap-1 rounded text-xs font-semibold text-link hover:underline"
                      >
                        <Pencil className="size-3" aria-hidden />
                        {f.sku ? 'Cambiar artículo' : 'Buscar artículo'}
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`pill ${ESTILO_CERTEZA[f.certeza]}`}>
                        <i aria-hidden className="size-1.5 rounded-full bg-current" />
                        {f.certeza}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <textarea
                        value={f.observaciones}
                        onChange={(e) => actualizar(f.id, { observaciones: e.target.value })}
                        rows={2}
                        aria-label={`Observaciones del renglón ${idx + 1}`}
                        className="field w-full min-w-56 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        aria-label={`Quitar el renglón ${idx + 1}`}
                        onClick={() => onCambiar(filas.filter((x) => x.id !== f.id))}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-hi/15 hover:text-hi"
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
      </div>

      <div className="card flex flex-wrap items-center gap-3 px-6 py-4">
        <button
          type="button"
          onClick={onGuardar}
          disabled={guardando || filas.length === 0 || resumen.incompletas > 0}
          className="btn-primary"
        >
          <Save className="size-4" aria-hidden />
          {guardando ? 'Guardando…' : 'Guardar cotización'}
        </button>
        <button type="button" onClick={onDescartar} disabled={guardando} className="btn-ghost">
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
