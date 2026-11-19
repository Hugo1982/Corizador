import { CheckCircle2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Arquitectura } from '@/components/Arquitectura';
import { Encabezado, type Vista } from '@/components/Encabezado';
import { Historial } from '@/components/Historial';
import { Pasos } from '@/components/Pasos';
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
  const [vista, setVista] = useState<Vista>('arquitectura');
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

  const ancho = vista === 'arquitectura' ? 'max-w-[1760px]' : 'max-w-[1240px]';

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Encabezado vista={vista} onVista={setVista} ancho={ancho} />
      <main className={`mx-auto flex w-full flex-1 flex-col gap-5 px-5 ${vista === 'arquitectura' ? 'py-4' : 'py-6'} ${ancho}`}>
        {vista === 'arquitectura' && <Arquitectura onEmpezar={() => setVista('nueva')} />}

        {vista === 'historial' && <Historial version={versionHistorial} />}

        {vista === 'nueva' && (
          <>
            <Pasos actual={fase === 'guardada' ? 3 : fase === 'revision' || fase === 'guardando' ? 2 : 1} />
            {error && fase !== 'inicio' && (
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            {(fase === 'inicio' || fase === 'procesando') && (
              <>
                {error && fase === 'inicio' && (
                  <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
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
              <section className="card animate-fade-up p-8 text-center" aria-live="polite">
                <span className="mx-auto grid size-14 animate-pop place-items-center rounded-full bg-ok/15">
                  <CheckCircle2 className="size-8 text-ok" aria-hidden />
                </span>
                <h2 className="mt-3 text-[17px] font-semibold tracking-tight">Cotización guardada</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {guardada.lineas} renglones guardados a nombre de <strong>{guardada.alias}</strong>.
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  <button type="button" onClick={reiniciar} className="btn-primary">
                    Nueva cotización
                  </button>
                  <button type="button" onClick={() => setVista('historial')} className="btn-ghost">
                    Ver mis cotizaciones
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </main>
      <footer className="py-4 text-center text-[11px] text-faint">
        Demostración con datos sintéticos · Fabric App, Foundry y Lakehouse
      </footer>
    </div>
  );
}

export default App;

