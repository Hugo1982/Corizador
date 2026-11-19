import { FileText, ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';

import { MAX_ARCHIVOS, prepararLista } from '@/lib/archivos';
import { EtapasAgente } from '@/components/EtapasAgente';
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
    <section aria-labelledby="titulo-carga" className="card animate-fade-up p-6">
      <h2 id="titulo-carga" className="text-[17px] font-semibold tracking-tight text-foreground">
        1. Sube la lista del cliente
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Una foto de una nota a mano, un PDF o texto pegado. El agente lee los renglones y propone el SKU más próximo del catálogo.
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={soltar}
        className={`group mt-5 flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-all ${
          arrastrando ? 'border-primary bg-accent shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-primary)_15%,transparent)]' : 'border-border-strong bg-secondary/60 hover:border-primary hover:bg-accent/60'
        }`}
      >
        <span className="grid size-12 place-items-center rounded-full bg-accentg text-primary-foreground shadow-elev transition-transform group-hover:-translate-y-0.5">
          <Upload className="size-5" aria-hidden />
        </span>
        <p className="text-sm font-medium">Arrastra aquí tus archivos o</p>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={trabajando}
          className="btn-ghost px-3 py-1.5"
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
        <div className="flex gap-2" aria-hidden>
          <span className="chip"><ImageIcon className="size-3.5" />Foto</span>
          <span className="chip"><FileText className="size-3.5" />PDF</span>
          <span className="chip">Texto</span>
        </div>
        <p className="text-xs text-muted-foreground">Imágenes, PDF o texto. Hasta {MAX_ARCHIVOS} archivos. Las fotos se reducen en tu navegador antes de enviarse.</p>
      </div>

      {files.length > 0 && (
        <ul className="mt-3 space-y-1" aria-label="Archivos elegidos">
          {files.map((f, idx) => (
            <li key={`${f.name}-${idx}`} className="flex items-center gap-2 rounded-lg border border-border bg-secondary px-3 py-1.5 text-sm">
              {f.type.startsWith('image/') ? <ImageIcon className="size-4" aria-hidden /> : <FileText className="size-4" aria-hidden />}
              <span className="truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
              <button
                type="button"
                aria-label={`Quitar ${f.name}`}
                disabled={trabajando}
                onClick={() => setFiles((a) => a.filter((_, i) => i !== idx))}
                className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <label htmlFor="texto-lista" className="mt-5 block text-[13px] font-semibold text-foreground">
        O pega el texto de la lista
      </label>
      <textarea
        id="texto-lista"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        disabled={trabajando}
        rows={4}
        placeholder={'8 track de 4" calibre 22\n22 tubos de 3/4 x 3/4 x 1.5 galv.'}
        className="field mt-1.5 w-full"
      />

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={procesar}
          disabled={!hayContenido || trabajando}
          className="btn-primary"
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
      {ocupado && <EtapasAgente segundos={segundos} />}
    </section>
  );
}
