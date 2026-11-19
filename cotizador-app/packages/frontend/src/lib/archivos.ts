import type { ArchivoEntrada } from '@/lib/cotizador';

const MAX_LADO_PX = 1800;
const CALIDAD_JPEG = 0.85;
const MAX_PAGINAS_PDF = 8;
const MIN_CARACTERES_TEXTO_PDF = 40;
export const MAX_ARCHIVOS = 8;

function canvasABase64(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/jpeg', CALIDAD_JPEG).split(',')[1] ?? '';
}

/** Reduce una foto (máximo 1800 px por lado) y la convierte a JPEG para que viaje ligera. */
export async function imagenABase64(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const escala = Math.min(1, MAX_LADO_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * escala));
  canvas.height = Math.max(1, Math.round(bitmap.height * escala));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no pudo procesar la imagen.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvasABase64(canvas);
}

/** PDF con capa de texto: se envía el texto. PDF escaneado: se envían las páginas como imágenes. */
export async function pdfAArchivos(file: File): Promise<ArchivoEntrada[]> {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const paginas = Math.min(doc.numPages, MAX_PAGINAS_PDF);

  let texto = '';
  for (let p = 1; p <= paginas; p++) {
    const contenido = await (await doc.getPage(p)).getTextContent();
    texto += contenido.items.map((i) => ('str' in i ? i.str + ('hasEOL' in i && i.hasEOL ? '\n' : ' ') : '')).join('') + '\n';
  }
  if (texto.replace(/\s+/g, '').length >= MIN_CARACTERES_TEXTO_PDF) {
    return [{ tipo: 'texto', nombre: file.name, contenido: texto.trim() }];
  }

  const imagenes: ArchivoEntrada[] = [];
  for (let p = 1; p <= paginas; p++) {
    const pagina = await doc.getPage(p);
    const base = pagina.getViewport({ scale: 1 });
    const viewport = pagina.getViewport({ scale: Math.min(2, MAX_LADO_PX / Math.max(base.width, base.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('El navegador no pudo dibujar el PDF.');
    await pagina.render({ canvas, canvasContext: ctx, viewport }).promise;
    imagenes.push({ tipo: 'imagen', nombre: `${file.name} (pág. ${p})`, mime: 'image/jpeg', contenido: canvasABase64(canvas) });
  }
  return imagenes;
}

export interface ListaPreparada {
  archivos: ArchivoEntrada[];
  origen: string;
}

/** Convierte lo que eligió el usuario (fotos, PDF, texto) en archivos listos para la Function. */
export async function prepararLista(files: File[], textoPegado: string): Promise<ListaPreparada> {
  const archivos: ArchivoEntrada[] = [];
  for (const f of files) {
    if (f.type.startsWith('image/')) {
      archivos.push({ tipo: 'imagen', nombre: f.name, mime: 'image/jpeg', contenido: await imagenABase64(f) });
    } else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      archivos.push(...(await pdfAArchivos(f)));
    } else {
      archivos.push({ tipo: 'texto', nombre: f.name, contenido: await f.text() });
    }
  }
  if (textoPegado.trim()) archivos.push({ tipo: 'texto', nombre: 'texto pegado', contenido: textoPegado.trim() });
  const nombres = files.map((f) => f.name);
  if (textoPegado.trim()) nombres.push('texto pegado');
  return { archivos, origen: nombres.join(', ').slice(0, 300) || 'sin origen' };
}
