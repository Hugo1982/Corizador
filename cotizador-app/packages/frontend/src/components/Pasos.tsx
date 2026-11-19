import { Check } from 'lucide-react';

const PASOS = ['Subir lista', 'Revisar propuesta', 'Guardar'] as const;

interface Props {
  actual: 1 | 2 | 3;
}

export function Pasos({ actual }: Props) {
  return (
    <ol aria-label="Progreso de la cotización" className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {PASOS.map((texto, i) => {
        const n = i + 1;
        const hecho = n < actual || actual === 3;
        const activo = n === actual && actual !== 3;
        return (
          <li key={texto} aria-current={activo ? 'step' : undefined} className="flex items-center gap-2">
            <span
              className={`grid size-6 place-items-center rounded-full text-[11px] font-bold transition-colors ${
                hecho
                  ? 'bg-ok text-primary-foreground'
                  : activo
                    ? 'bg-accentg text-primary-foreground animate-pulse-ring'
                    : 'border border-input bg-card text-faint'
              }`}
            >
              {hecho ? <Check className="size-3.5" aria-hidden /> : n}
            </span>
            <span className={`text-[13px] font-semibold ${activo || hecho ? 'text-foreground' : 'text-faint'}`}>{texto}</span>
            {n < PASOS.length && <span aria-hidden className={`mx-1 h-px w-8 sm:w-14 ${hecho ? 'bg-ok' : 'bg-border'}`} />}
          </li>
        );
      })}
    </ol>
  );
}
