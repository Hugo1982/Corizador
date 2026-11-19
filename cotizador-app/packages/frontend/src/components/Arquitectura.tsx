import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useTheme } from '@/hooks/theme.context';

interface Props {
  onEmpezar: () => void;
}

const ALTO_MINIMO = 640;

export function Arquitectura({ onEmpezar }: Props) {
  const { isDark } = useTheme();
  const marco = useRef<HTMLIFrameElement>(null);
  const [temaInicial] = useState(isDark);
  const [alto, setAlto] = useState(ALTO_MINIMO);

  useEffect(() => {
    const recibir = (e: MessageEvent) => {
      if (e.source !== marco.current?.contentWindow || e.origin !== window.location.origin) return;
      const datos = e.data as { tipo?: string; alto?: number } | null;
      if (datos?.tipo === 'arquitectura:alto' && typeof datos.alto === 'number' && Number.isFinite(datos.alto)) {
        setAlto(Math.max(ALTO_MINIMO, Math.ceil(datos.alto)));
      }
    };
    window.addEventListener('message', recibir);
    return () => window.removeEventListener('message', recibir);
  }, []);

  const enviarTema = (oscuro: boolean) =>
    marco.current?.contentWindow?.postMessage({ tipo: 'arquitectura:tema', oscuro }, window.location.origin);

  useEffect(() => {
    enviarTema(isDark);
  }, [isDark]);

  return (
    <section aria-label="Arquitectura de la solución" className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight">Así funciona el cotizador</h2>
          <p className="text-[12.5px] text-muted-foreground">
            Recorre la arquitectura paso a paso o haz clic en cualquier pieza para ver qué hace.
          </p>
        </div>
        <button type="button" onClick={onEmpezar} className="btn-primary ml-auto">
          Empezar una cotización
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
      <iframe
        ref={marco}
        title="Arquitectura del cotizador con IA"
        src={`/arquitectura.html?embed=1&theme=${temaInicial ? 'dark' : 'light'}`}
        onLoad={() => enviarTema(isDark)}
        style={{ height: alto }}
        className="block w-full border-0"
      />
    </section>
  );
}
