import { CheckCircle2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Encabezado, type Vista } from '@/components/Encabezado';
import { Historial } from '@/components/Historial';
import { TablaPropuesta } from '@/components/TablaPropuesta';
import { ZonaCarga } from '@/components/ZonaCarga';
import {
  aEntradaGuardar,
  aFilas,
  mensajeDeError,
  type ArchivoEntrada,
  type FilaRevision,
} from '@/lib/cotizador';
import { getRayfinClient } from '@/lib/rayfin-client';

type Fase = 'inicio' | 'procesando' | 'revision' | 'guardando' | 'guardada';

const TIEMPO_MAXIMO_MS = 240_000;

function App() {
  const [vista, setVista] = useState<Vista>('nueva');
  const [fase, setFase] = useState<Fase>('inicio');
  const [filas, setFilas] = useState<FilaRevision[]>([]);
  const [origen, setOrigen] = useState('');
  const [duracion, setDuracion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardada, setGuardada] = useState<{ alias: string; lineas: number } | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [versionHistorial, setVersionHistorial] = useState(0);
  const inicioProceso = useRef(0);

  useEffect(() => {
    if (fase !== 'procesando') return;
    const reloj = setInterval(() => setSegundos(Math.floor((Date.now() - inicioProceso.current) / 1000)), 1000);
    return () => clearInterval(reloj);
  }, [fase]);

  const reiniciar = () => {
    setFase('inicio');
    setFilas([]);
    setError(null);
    setGuardada(null);
    setDuracion(null);
  };

  const procesar = async (archivos: ArchivoEntrada[], origenLista: string) => {
    setError(null);
    inicioProceso.current = Date.now();
    setSegundos(0);
    setFase('procesando');
    try {
      const client = await getRayfinClient();
      const r = await client.functions.procesarLista.invoke({ entrada: { archivos } }, { timeoutMs: TIEMPO_MAXIMO_MS });
      if (!r.ok) {
        setError(r.mensaje || 'No se pudo procesar la lista.');
        setFase('inicio');
        return;
      }
      setFilas(aFilas(r.lineas));
      setOrigen(origenLista);
      setDuracion(r.duracionMs / 1000);
      setFase('revision');
    } catch (e) {
      setError(mensajeDeError(e));
      setFase('inicio');
    }
  };

  const guardar = async () => {
    setError(null);
    setFase('guardando');
    try {
      const client = await getRayfinClient();
      const r = await client.functions.guardarCotizacion.invoke({ entrada: aEntradaGuardar(origen, filas) });
      if (!r.ok) {
        setError(r.mensaje || 'No se pudo guardar la cotización.');
        setFase('revision');
        return;
      }
      setGuardada({ alias: r.vendedor_alias, lineas: r.lineasGuardadas });
      setVersionHistorial((v) => v + 1);
      setFase('guardada');
    } catch (e) {
      setError(mensajeDeError(e));
      setFase('revision');
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Encabezado vista={vista} onVista={setVista} />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        {vista === 'historial' && <Historial version={versionHistorial} />}

        {vista === 'nueva' && (
          <>
            {error && fase !== 'inicio' && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            {(fase === 'inicio' || fase === 'procesando') && (
              <>
                {error && fase === 'inicio' && (
                  <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                )}
                <ZonaCarga ocupado={fase === 'procesando'} segundos={segundos} onProcesar={procesar} />
              </>
            )}

            {(fase === 'revision' || fase === 'guardando') && (
              <TablaPropuesta
                filas={filas}
                guardando={fase === 'guardando'}
                duracionSegundos={duracion}
                onCambiar={setFilas}
                onGuardar={guardar}
                onDescartar={reiniciar}
              />
            )}

            {fase === 'guardada' && guardada && (
              <section className="rounded-lg border border-border bg-card p-6 text-center" aria-live="polite">
                <CheckCircle2 className="mx-auto size-8 text-green-600" aria-hidden />
                <h2 className="mt-2 text-base font-semibold">Cotización guardada</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {guardada.lineas} renglones guardados a nombre de <strong>{guardada.alias}</strong>.
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  <button type="button" onClick={reiniciar} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                    Nueva cotización
                  </button>
                  <button type="button" onClick={() => setVista('historial')} className="rounded-md border border-border px-4 py-2 text-sm hover:bg-accent">
                    Ver mis cotizaciones
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;

