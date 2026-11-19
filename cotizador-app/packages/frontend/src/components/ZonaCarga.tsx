import { FileText, ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';

import { MAX_ARCHIVOS, prepararLista } from '@/lib/archivos';
import { mensajeDeError, type ArchivoEntrada } from '@/lib/cotizador';

interface Props {
  ocupado: boolean;
  segundos: number;
  onProcesar: (archivos: ArchivoEntrada[], origen: string) => void;
}

const ACEPTA = 'image/*,.pdf,.txt,.csv';

export function ZonaCarga({ ocupado, segundos, onProcesar }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [texto, setTexto] = useState('');
  const [arrastrando, setArrastrando] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const agregar = (nuevos: FileList | File[]) => {
    setError(null);
    setFiles((actuales) => [...actuales, ...Array.from(nuevos)].slice(0, MAX_ARCHIVOS));
  };

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastrando(false);
    if (e.dataTransfer.files.length > 0) agregar(e.dataTransfer.files);
  };

  const hayContenido = files.length > 0 || texto.trim().length > 0;
  const trabajando = ocupado || preparando;

  const procesar = async () => {
    setError(null);
    setPreparando(true);
    try {
      const lista = await prepararLista(files, texto);
      onProcesar(lista.archivos, lista.origen);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setPreparando(false);
    }
  };

  return (
    <section aria-labelledby="titulo-carga" className="rounded-lg border border-border bg-card p-5">
      <h2 id="titulo-carga" className="text-base font-semibold">
        1. Sube la lista del cliente
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Una foto de una nota a mano, un PDF o texto pegado. El agente lee los renglones y propone el SKU más próximo del catálogo.
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={soltar}
        className={`mt-4 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${
          arrastrando ? 'border-primary bg-accent' : 'border-border'
        }`}
      >
        <Upload className="size-6 text-muted-foreground" aria-hidden />
        <p className="text-sm">Arrastra aquí tus archivos o</p>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={trabajando}
          className="rounded-md border border-border bg-secondary px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
        >
          Elegir archivos
        </button>
        <input
          ref={input}
          type="file"
          accept={ACEPTA}
          multiple
          className="hidden"
          aria-label="Elegir archivos de la lista"
          onChange={(e) => {
            if (e.target.files) agregar(e.target.files);
            e.target.value = '';
          }}
        />
        <p className="text-xs text-muted-foreground">Imágenes, PDF o texto. Hasta {MAX_ARCHIVOS} archivos. Las fotos se reducen en tu navegador antes de enviarse.</p>
      </div>

      {files.length > 0 && (
        <ul className="mt-3 space-y-1" aria-label="Archivos elegidos">
          {files.map((f, idx) => (
            <li key={`${f.name}-${idx}`} className="flex items-center gap-2 rounded-md bg-muted px-3 py-1.5 text-sm">
              {f.type.startsWith('image/') ? <ImageIcon className="size-4" aria-hidden /> : <FileText className="size-4" aria-hidden />}
              <span className="truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
              <button
                type="button"
                aria-label={`Quitar ${f.name}`}
                disabled={trabajando}
                onClick={() => setFiles((a) => a.filter((_, i) => i !== idx))}
                className="ml-auto rounded p-1 hover:bg-accent"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <label htmlFor="texto-lista" className="mt-4 block text-sm font-medium">
        O pega el texto de la lista
      </label>
      <textarea
        id="texto-lista"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        disabled={trabajando}
        rows={4}
        placeholder={'8 track de 4" calibre 22\n22 tubos de 3/4 x 3/4 x 1.5 galv.'}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />

      {error && (
        <p role="alert" className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={procesar}
          disabled={!hayContenido || trabajando}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {trabajando && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {preparando ? 'Preparando archivos…' : ocupado ? 'Leyendo la lista…' : 'Procesar lista'}
        </button>
        {ocupado && (
          <span role="status" className="text-sm text-muted-foreground">
            El agente está leyendo y buscando en el catálogo. Suele tardar entre 30 y 60 segundos ({segundos} s).
          </span>
        )}
      </div>
    </section>
  );
}
