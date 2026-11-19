import { useEffect, useRef, useState } from 'react';

import { useTheme } from '@/hooks/theme.context';

interface Props {
  onEmpezar: () => void;
}

/** La arquitectura interactiva ocupa el alto que deja la ventana: el diagrama y el panel quedan lado a lado, sin desplazamiento vertical. */
export function Arquitectura({ onEmpezar }: Props) {
  const { isDark } = useTheme();
  const marco = useRef<HTMLIFrameElement>(null);
  const [temaInicial] = useState(isDark);

  useEffect(() => {
    const recibir = (e: MessageEvent) => {
      if (e.source !== marco.current?.contentWindow || e.origin !== window.location.origin) return;
      const datos = e.data as { tipo?: string } | null;
      if (datos?.tipo === 'arquitectura:empezar') onEmpezar();
    };
    window.addEventListener('message', recibir);
    return () => window.removeEventListener('message', recibir);
  }, [onEmpezar]);

  const enviarTema = (oscuro: boolean) =>
    marco.current?.contentWindow?.postMessage({ tipo: 'arquitectura:tema', oscuro }, window.location.origin);

  useEffect(() => {
    enviarTema(isDark);
  }, [isDark]);

  return (
    <section aria-label="Arquitectura de la solución" className="flex flex-1 flex-col">
      <iframe
        ref={marco}
        title="Arquitectura del cotizador con IA"
        src={`/arquitectura.html?embed=1&theme=${temaInicial ? 'dark' : 'light'}`}
        onLoad={() => enviarTema(isDark)}
        className="block min-h-[560px] w-full flex-1 border-0"
      />
    </section>
  );
}