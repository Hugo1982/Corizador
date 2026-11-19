import { Moon, Sun, UserRound } from 'lucide-react';

import { useAuth } from '@/hooks/auth.context';
import { useTheme } from '@/hooks/theme.context';
import { aliasDeCorreo } from '@/lib/cotizador';

export type Vista = 'nueva' | 'historial';

interface Props {
  vista: Vista;
  onVista: (v: Vista) => void;
}

export function Encabezado({ vista, onVista }: Props) {
  const { session } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const alias = aliasDeCorreo(session?.user?.email);

  const pestana = (id: Vista, texto: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={vista === id}
      onClick={() => onVista(id)}
      className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        vista === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
      }`}
    >
      {texto}
    </button>
  );

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold tracking-tight">Cotizador con IA</h1>
          <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
            Datos de demostración
          </span>
        </div>
        <nav role="tablist" aria-label="Secciones" className="flex gap-1">
          {pestana('nueva', 'Nueva cotización')}
          {pestana('historial', 'Mis cotizaciones')}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5" title="Alias del vendedor (de tu inicio de sesión)">
            <UserRound className="size-4" aria-hidden />
            {alias}
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="rounded-md p-1.5 hover:bg-accent hover:text-accent-foreground"
          >
            {isDark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
    </header>
  );
}
