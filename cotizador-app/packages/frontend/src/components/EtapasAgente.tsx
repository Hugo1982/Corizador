import { Check, Loader2 } from 'lucide-react';

// Las etapas son las del pipeline de la Function. El avance es una estimación por tiempo
// transcurrido (la respuesta llega completa al final), solo para dar contexto mientras se espera.
const ETAPAS = [
  { texto: 'Lee la foto, el PDF o el texto', desde: 0 },
  { texto: 'Interpreta medidas, calibres y acabados', desde: 8 },
  { texto: 'Busca candidatos en el catálogo del Lakehouse', desde: 14 },
  { texto: 'Elige el SKU más próximo y explica la diferencia', desde: 17 },
  { texto: 'Valida cada SKU contra el catálogo', desde: 30 },
] as const;

export function EtapasAgente({ segundos }: { segundos: number }) {
  let activa = 0;
  ETAPAS.forEach((e, i) => {
    if (segundos >= e.desde) activa = i;
  });

  return (
    <div aria-hidden className="mt-4 overflow-hidden rounded-xl border border-border bg-secondary p-4">
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full w-full animate-shimmer rounded-full"
          style={{
            backgroundImage:
              'linear-gradient(90deg, transparent 0%, var(--color-primary) 40%, var(--color-link) 60%, transparent 100%)',
            backgroundSize: '200% 100%',
          }}
        />
      </div>
      <ol className="space-y-2">
        {ETAPAS.map((e, i) => (
          <li
            key={e.texto}
            className={`flex items-center gap-2.5 text-[13px] transition-colors ${
              i < activa ? 'text-muted-foreground' : i === activa ? 'font-semibold text-foreground' : 'text-faint'
            }`}
          >
            {i < activa ? (
              <Check className="size-4 text-ok" />
            ) : i === activa ? (
              <Loader2 className="size-4 animate-spin text-link" />
            ) : (
              <span className="grid size-4 place-items-center">
                <span className="size-1.5 rounded-full bg-border-strong" />
              </span>
            )}
            {e.texto}
          </li>
        ))}
      </ol>
    </div>
  );
}
