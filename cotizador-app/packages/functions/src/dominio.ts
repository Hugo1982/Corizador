export type Certeza = 'Alta' | 'Media' | 'Baja';
export type UnidadMedida = 'pulg' | 'mm' | 'cm';

export interface ArchivoEntrada {
  /** "imagen": contenido en base64 sin prefijo data:. "texto": texto plano (por ejemplo, el texto de un PDF). */
  tipo: 'imagen' | 'texto';
  nombre?: string;
  /** Solo imágenes, por ejemplo image/png o image/jpeg. */
  mime?: string;
  contenido: string;
}

export interface EntradaProcesar {
  archivos: ArchivoEntrada[];
}

export interface LineaExtraida {
  n: number;
  cantidad: number | null;
  /** Transcripción literal de lo que se ve en la hoja. */
  texto_original: string;
  /** Lectura más probable en contexto ferretero (corrige letras mal formadas, por ejemplo "prepal" por "placas"). */
  lectura_probable: string;
  legible: boolean;
}

export interface Intencion {
  n: number;
  tipo: string | null;
  terminos: string[];
  acabado: string | null;
  /** true cuando el acabado no venía escrito y se tomó del resto de la lista. */
  acabado_asumido: boolean;
  dim_a: number | null;
  dim_b: number | null;
  unidad_dim: UnidadMedida | null;
  espesor: number | null;
  unidad_espesor: 'mm' | 'pulg' | null;
  calibre: number | null;
  grano: number | null;
  departamento: string | null;
  linea: string | null;
  ambiguo: string | null;
}

export interface Candidato {
  sku: string;
  descripcion: string;
  presentacion: string | null;
  presentaciones: string | null;
  marca: string | null;
  departamento: string;
  linea: string;
  tipo: string | null;
  acabado: string | null;
  a_mm: number | null;
  b_mm: number | null;
  c_mm: number | null;
  calibre: number | null;
  grano: number | null;
  puntaje: number;
}

export interface ObjetivoMm {
  a: number | null;
  b: number | null;
  espesor: number | null;
}

export interface Alternativa {
  sku: string;
  descripcion: string;
}

export interface LineaPropuesta {
  n: number;
  cantidad: number | null;
  texto_original: string;
  legible: boolean;
  sku: string | null;
  descripcion_catalogo: string | null;
  presentacion: string | null;
  marca: string | null;
  linea: string | null;
  certeza: Certeza;
  observaciones: string;
  revisar: boolean;
  alternativas: Alternativa[];
}

export interface ResumenProceso {
  total: number;
  alta: number;
  media: number;
  baja: number;
  sinSku: number;
  revisar: number;
}

export interface ResultadoProcesar {
  ok: boolean;
  codigo: string;
  mensaje: string;
  lineas: LineaPropuesta[];
  resumen: ResumenProceso;
  duracionMs: number;
}

export interface FilaJerarquia {
  departamento: string;
  linea: string;
  n: number;
}

export interface Sinonimo {
  termino: string;
  equivalente: string;
  departamento: string | null;
  linea: string | null;
}

export interface CalibreMm {
  calibre: number;
  espesor_mm: number;
}

export interface TipoPorDepartamento {
  tipo: string;
  departamento: string;
  n: number;
}

export interface ContextoCatalogo {
  /** Dónde aparece cada tipo de producto en el catálogo; sirve para corregir un departamento incoherente. */
  tiposPorDepartamento?: TipoPorDepartamento[];
  jerarquia: FilaJerarquia[];
  sinonimos: Sinonimo[];
  calibres: CalibreMm[];
}


export interface LineaAGuardar {
  n: number;
  sku: string | null;
  cantidad: number;
  observaciones: string;
  texto_original: string;
  descripcion_catalogo: string | null;
  certeza: Certeza;
}

export interface GuardarCotizacionEntrada {
  /** Nombre del archivo o "texto pegado"; solo informativo. */
  origen: string;
  lineas: LineaAGuardar[];
}

export interface GuardarCotizacionResultado {
  ok: boolean;
  codigo: string;
  mensaje: string;
  cotizacionId: string;
  vendedor_alias: string;
  lineasGuardadas: number;
}

export interface ProductoEncontrado {
  sku: string;
  descripcion: string;
  presentacion: string | null;
  marca: string | null;
  linea: string;
}

export interface BuscarProductosResultado {
  ok: boolean;
  mensaje: string;
  productos: ProductoEncontrado[];
}
