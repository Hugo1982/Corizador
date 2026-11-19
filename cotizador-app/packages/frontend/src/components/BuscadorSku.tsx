import { Loader2, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { getRayfinClient } from '@/lib/rayfin-client';
import { mensajeDeError, type LineaPropuesta, type ProductoEncontrado } from '@/lib/cotizador';

interface Props {
  textoOriginal: string;
  alternativas: LineaPropuesta['alternativas'];
  onElegir: (p: { sku: string; descripcion: string; presentacion: string | null }) => void;
  onCerrar: () => void;
}

export function BuscadorSku({ textoOriginal, alternativas, onElegir, onCerrar }: Props) {
  const [consulta, setConsulta] = useState('');
  const [resultados, setResultados] = useState<ProductoEncontrado[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const activa = consulta.trim().length >= 2;

  useEffect(() => {
    input.current?.focus();
    const cerrarConEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', cerrarConEsc);
    return () => window.removeEventListener('keydown', cerrarConEsc);
  }, [onCerrar]);

  useEffect(() => {
    const texto = consulta.trim();
    if (texto.length < 2) return;
    let vigente = true;
    const espera = setTimeout(async () => {
      setBuscando(true);
      try {
        const client = await getRayfinClient();
        const r = await client.functions.buscarProductos.invoke({ consulta: texto });
        if (!vigente) return;
        setResultados(r.productos);
        setMensaje(r.ok ? (r.productos.length === 0 ? 'No hay artículos con esas palabras.' : null) : r.mensaje);
      } catch (e) {
        if (vigente) setMensaje(mensajeDeError(e));
      } finally {
        if (vigente) setBuscando(false);
      }
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [consulta]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--scrim)] p-4 pt-24 backdrop-blur-[2px]" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar otro artículo del catálogo"
        className="w-full max-w-xl animate-fade-up overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border bg-secondary px-4 py-3">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input
            ref={input}
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            placeholder="Busca por descripción o escribe un SKU"
            aria-label="Buscar en el catálogo"
            className="w-full bg-transparent text-sm outline-none"
          />
          {buscando && <Loader2 className="size-4 animate-spin" aria-hidden />}
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded p-1 hover:bg-accent">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="max-h-96 overflow-y-auto p-2">
          <p className="px-2 pb-2 text-xs text-muted-foreground">Renglón: “{textoOriginal}”</p>
          {activa && mensaje && <p className="px-2 py-2 text-sm text-muted-foreground">{mensaje}</p>}
          {!activa && alternativas.length > 0 && (
            <>
              <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">Otras opciones cercanas</p>
              <ul>
                {alternativas.map((a) => (
                  <li key={a.sku}>
                    <button
                      type="button"
                      onClick={() => onElegir({ sku: a.sku, descripcion: a.descripcion, presentacion: null })}
                      className="flex w-full flex-col rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent"
                    >
                      <span className="text-sm">{a.descripcion}</span>
                      <span className="text-xs text-muted-foreground">SKU {a.sku}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <ul>
            {(activa ? resultados : []).map((p) => (
              <li key={p.sku}>
                <button
                  type="button"
                  onClick={() => onElegir({ sku: p.sku, descripcion: p.descripcion, presentacion: p.presentacion })}
                  className="flex w-full flex-col rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent"
                >
                  <span className="text-sm">{p.descripcion}</span>
                  <span className="text-xs text-muted-foreground">
                    SKU {p.sku} · {p.linea}
                    {p.presentacion ? ` · ${p.presentacion}` : ''}
                    {p.marca ? ` · ${p.marca}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

