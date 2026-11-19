import { Moon, ReceiptText, Sun, UserRound } from 'lucide-react';

import { useAuth } from '@/hooks/auth.context';
import { useTheme } from '@/hooks/theme.context';
import { aliasDeCorreo } from '@/lib/cotizador';

export type Vista = 'arquitectura' | 'nueva' | 'historial';

interface Props {
  vista: Vista;
  onVista: (v: Vista) => void;
  /** Clase de ancho máximo del contenido (la pestaña Arquitectura usa un ancho mayor). */
  ancho?: string;
}

export function Encabezado({ vista, onVista, ancho = 'max-w-[1240px]' }: Props) {
  const { session } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const alias = aliasDeCorreo(session?.user?.email);

  const pestana = (id: Vista, texto: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={vista === id}
      onClick={() => onVista(id)}
      className={`-mb-px border-b-2 px-4 py-2.5 text-[13px] font-semibold transition-colors ${
        vista === id
          ? 'border-link text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      }`}
    >
      {texto}
    </button>
  );

  return (
    <header>
      <div className="bg-hero shadow-[0_4px_18px_var(--bar-glow)]">
        <div className={`mx-auto flex ${ancho} flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4`}>
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/40"
            >
              <ReceiptText className="size-5" />
            </span>
            <span aria-hidden className="hidden h-9 w-px bg-white/40 sm:block" />
            <div className="min-w-0">
              <h1 className="text-[17px] font-semibold leading-[1.2] tracking-tight">Cotizador con IA</h1>
              <p className="text-[12.5px] leading-[1.35] text-white/85">
                Lee la lista del cliente, propone el SKU más próximo y tú confirmas
              </p>
            </div>
            <span className="rounded-full border border-white/50 bg-white/15 px-2.5 py-0.5 text-xs font-medium">
              Datos de demostración
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-white/50 bg-white/15 px-3 py-1.5 text-[12.5px] font-semibold"
              title="Alias del vendedor (de tu inicio de sesión)"
            >
              <UserRound className="size-4" aria-hidden />
              <span>{alias}</span>
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/15 px-3 py-1.5 text-[12.5px] font-semibold transition hover:bg-white hover:text-[#0f6cbd]"
            >
              {isDark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
              <span aria-hidden>{isDark ? 'Claro' : 'Oscuro'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="border-b border-border bg-card">
        <nav role="tablist" aria-label="Secciones" className={`mx-auto flex ${ancho} gap-1 px-5`}>
          {pestana('arquitectura', 'Arquitectura')}
          {pestana('nueva', 'Nueva cotización')}
          {pestana('historial', 'Mis cotizaciones')}
        </nav>
      </div>
    </header>
  );
}
