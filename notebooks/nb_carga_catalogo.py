# Fabric notebook source

# METADATA ********************

# META {
# META   "kernel_info": {
# META     "name": "synapse_pyspark"
# META   },
# META   "dependencies": {
# META     "lakehouse": {
# META       "default_lakehouse": "<lakehouse-id>",
# META       "default_lakehouse_name": "<lakehouse-name>",
# META       "default_lakehouse_workspace_id": "<workspace-id>"
# META     }
# META   }
# META }

# MARKDOWN ********************

# # Carga y limpieza del catálogo
#
# Lee el CSV del catálogo (delimitado por `;`, Latin-1, con una fila vacía antes del encabezado) desde
# `Files/catalogo/catalogo.csv` y publica en el Lakehouse (esquema `dbo`):
#
# | Tabla | Contenido |
# |---|---|
# | `dim_producto` | Un renglón por SKU, con texto normalizado para búsqueda |
# | `dim_producto_atributos` | Tipo, acabado, medidas (también en mm), longitud, calibre y grano extraídos de la descripción |
# | `dim_sinonimos` | Vocabulario del oficio (por ejemplo track = canal, stud = poste) |
# | `dim_calibre` | Calibre de lámina a espesor en mm (referencial) |
# | `dim_producto_conflictos` | SKUs con descripciones distintas (para revisar) |
# | `carga_log` | Auditoría de cada carga |

# CELL ********************

# Parámetros
RUTA_CSV = "/lakehouse/default/Files/catalogo/catalogo.csv"
ESQUEMA = "dbo"

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

import re
import unicodedata

import pandas as pd

ENCABEZADO_ESPERADO = ["DESARROLLADOR", "DEPARTAMENTO", "LINEA", "SUBLINEA", "PRODUCTO", "DESCRIPCION PRODUCTO", "PRESENT.", "MARCA", "DETALLE"]
COLUMNAS = ["desarrollador", "departamento", "linea", "sublinea", "sku", "descripcion", "presentacion", "marca", "detalle"]


def normalizar(texto):
    """Mayúsculas, sin acentos y con espacios colapsados."""
    t = unicodedata.normalize("NFKD", str(texto or ""))
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = t.replace("”", '"').replace("“", '"').replace("″", '"').replace("’", "'")
    return re.sub(r"\s+", " ", t).strip().upper()


def limpiar(texto):
    return re.sub(r"\s+", " ", str(texto or "")).strip()


def leer_catalogo(ruta):
    raw = pd.read_csv(ruta, sep=";", encoding="latin-1", dtype=str, header=None, keep_default_na=False)
    fila = next((i for i, r in raw.iterrows() if normalizar(r.iloc[1]) == "DEPARTAMENTO"), None)
    if fila is None:
        raise ValueError("No se encontró la fila de encabezado (columna 'Departamento').")
    encabezado = [normalizar(c) for c in raw.iloc[fila]]
    if encabezado[: len(ENCABEZADO_ESPERADO)] != ENCABEZADO_ESPERADO:
        raise ValueError(f"Encabezado inesperado: {encabezado}")
    df = raw.iloc[fila + 1 :, : len(COLUMNAS)].copy()
    df.columns = COLUMNAS
    return df.reset_index(drop=True)


def construir_dim_producto(df):
    df = df.copy()
    for c in COLUMNAS:
        df[c] = df[c].map(limpiar)
    df = df[df["sku"] != ""]
    # Entre filas del mismo SKU se prefiere la de COMPRA/VENTA y se conservan todas las presentaciones
    df["_prio"] = (df["detalle"].str.upper() != "COMPRA/VENTA").astype(int)
    df = df.sort_values(["sku", "_prio"], kind="stable")
    n_desc = df.groupby("sku")["descripcion"].nunique()
    conflictos = df[df["sku"].isin(n_desc[n_desc > 1].index)][["sku", "descripcion", "departamento", "linea", "presentacion"]]
    pres = df.groupby("sku")["presentacion"].apply(lambda s: " | ".join(dict.fromkeys(x for x in s if x)))
    dim = df.drop_duplicates("sku", keep="first").drop(columns="_prio").copy()
    dim["presentaciones"] = dim["sku"].map(pres)

    def marca_real(r):
        m = normalizar(r["marca"])
        if m in ("", "GENERAL") or m in (normalizar(r["linea"]), normalizar(r["sublinea"])):
            return None
        return r["marca"]

    dim["marca_real"] = dim.apply(marca_real, axis=1)
    dim["texto_busqueda"] = dim["descripcion"].map(normalizar)
    cols = ["sku", "descripcion", "departamento", "linea", "sublinea", "presentacion", "presentaciones",
            "marca", "marca_real", "detalle", "desarrollador", "texto_busqueda"]
    return dim[cols].reset_index(drop=True), conflictos.reset_index(drop=True)


# ---------- Atributos extraídos de la descripción ----------
NUM = r"(?:\d{1,2}[ .\-]\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?)"
RX_LONGITUD = re.compile(r"(?<![\d/])(\d+(?:[.,]\d+)?)\s*(?:MTS|MTR|MT|M)\b")
RX_DIMS = re.compile(r"(?<![\w.])(" + NUM + r')\s*["”]?\s*[X×]\s*(' + NUM + r')(?:\s*["”]?\s*[X×]\s*(' + NUM + r"))?")
RX_UNA_PULG = re.compile(r'(?<![\w.])(' + NUM + r')\s*["”]')
RX_NUM = re.compile(r"(?<![\w.#/-])" + NUM + r"(?!/)(?![A-WYZa-wyz_\d])")
RX_PLACA_CM = re.compile(r"(?<![\w.])(\d+(?:[.,]\d+)?)\s*X\s*(\d+(?:[.,]\d+)?)\s*CM\b")
RX_FRACCION = re.compile(r"(?<![\w.])(\d+/\d+)(?![\w/])")
RX_LAMINA_M = re.compile(r"(?<![\w.])(\d+[.,]\d+)\s*X\s*(\d+[.,]\d+)\s*(?:MTS|MTR|M)\b")
RX_ESPESOR_MM = re.compile(r"(?<![\w.])(\d+(?:[.,]\d+)?)\s*MM\b")
RX_CALIBRE = re.compile(r"(?:#\s*|\bCAL(?:IBRE)?\.?\s*)(\d{1,2})\b")
RX_GRANO = re.compile(r"(?:#\s*|\bGR(?:ANO)?\.?\s*|\bZ)(\d{2,3})\b")

TIPOS = ["GYPSUM CANAL", "GYPSUM POSTE", "GYPSUM FURRING", "DISCO FLAP", "TUBO", "PERFIL", "PLATINA", "ANGULAR", "VARILLA",
         "MALLA", "PLACA", "LAMINA", "DISCO", "LIJA", "PERNO", "TORNILLO", "CLAVO", "BISAGRA", "SOLDAD", "ALAMBRE", "TUERCA", "ARANDELA"]
TIPOS_CON_MEDIDA = {"TUBO", "PERFIL", "PLATINA", "ANGULAR", "VARILLA", "GYPSUM CANAL", "GYPSUM POSTE", "GYPSUM FURRING",
                    "DISCO", "DISCO FLAP", "PERNO", "TORNILLO", "BISAGRA"}
TIPOS_UNICA_MEDIDA = {"DISCO", "DISCO FLAP", "PERNO", "TORNILLO", "BISAGRA", "VARILLA"}
TIPOS_SECCION = {"TUBO", "PERFIL", "PLATINA", "ANGULAR"}  # la orientación del rectángulo no importa (1x2 = 2x1)
LINEAS_EN_MM = {"TUBO ESTRUCTURAL", "TUBO INDUSTRIAL", "TUBO REDONDO"}


def a_numero(tok):
    """Convierte '1.1/2', '1-5/8', '3/4', '1.50' o '3,17' a float."""
    t = tok.strip().replace(",", ".")
    m = re.fullmatch(r"(\d+)[ .\-](\d+)/(\d+)", t)
    if m:
        return int(m.group(1)) + int(m.group(2)) / int(m.group(3))
    m = re.fullmatch(r"(\d+)/(\d+)", t)
    if m:
        return int(m.group(1)) / int(m.group(2))
    return float(t)


def detectar_tipo(texto):
    mejor = None
    for t in TIPOS:
        m = re.search(r"\b" + t + (r"\w*" if t == "SOLDAD" else r"\b"), texto)
        if m and (mejor is None or m.start() < mejor[0] or (m.start() == mejor[0] and len(t) > len(mejor[1]))):
            mejor = (m.start(), t)
    return mejor[1] if mejor else None


def detectar_acabado(texto):
    if re.search(r"\bGALV\w*|\bGAL\b", texto):
        return "GALVANIZADO"
    if re.search(r"\bNEGRO\b|\bH\.?N\b|\bHIERRO NEGRO\b", texto):
        return "NEGRO"
    if re.search(r"\bINOX\w*", texto):
        return "INOXIDABLE"
    if re.search(r"\bALUMIN\w*", texto):
        return "ALUMINIO"
    return None


def extraer_atributos(texto_norm, linea_norm):
    tipo = detectar_tipo(texto_norm)
    out = {"tipo": tipo, "acabado": detectar_acabado(texto_norm), "unidad_medida": None,
           "medida_a": None, "medida_b": None, "medida_c": None, "a_mm": None, "b_mm": None, "c_mm": None,
           "dim_key": None, "longitud_m": None, "calibre": None, "grano": None}

    if tipo == "PLACA":
        p = RX_PLACA_CM.search(texto_norm)
        if p:
            out["unidad_medida"] = "mm"
            out["a_mm"], out["b_mm"] = (round(float(g.replace(",", ".")) * 10, 2) for g in p.groups())
            f = RX_FRACCION.search(texto_norm[p.end():])
            if f:
                out["c_mm"] = round(a_numero(f.group(1)) * 25.4, 2)
            lo, hi = sorted((out["a_mm"], out["b_mm"]))
            out["dim_key"] = f"{lo:g}x{hi:g}"
        return out
    if tipo == "LAMINA":
        s = RX_LAMINA_M.search(texto_norm)
        e = RX_ESPESOR_MM.search(texto_norm)
        if s:
            out["unidad_medida"] = "mm"
            out["a_mm"], out["b_mm"] = (round(float(g.replace(",", ".")) * 1000, 2) for g in s.groups())
        if e:
            out["unidad_medida"] = "mm"
            out["c_mm"] = float(e.group(1).replace(",", "."))
        return out

    resto = texto_norm
    m = RX_LONGITUD.search(resto)
    if m:
        out["longitud_m"] = float(m.group(1).replace(",", "."))
        resto = resto[: m.start()] + " " + resto[m.end():]

    es_abrasivo = tipo in ("DISCO", "DISCO FLAP", "LIJA")
    if es_abrasivo:
        g = RX_GRANO.search(resto)
        if g:
            out["grano"] = int(g.group(1))
            resto = resto[: g.start()] + " " + resto[g.end():]
    else:
        c = RX_CALIBRE.search(resto)
        if c:
            out["calibre"] = int(c.group(1))
            resto = resto[: c.start()] + " " + resto[c.end():]

    if tipo not in TIPOS_CON_MEDIDA:
        return out

    medidas = []
    d = RX_DIMS.search(resto)
    if d:
        medidas = [a_numero(g) for g in d.groups() if g]
    elif tipo in TIPOS_UNICA_MEDIDA or (tipo == "TUBO" and (linea_norm in LINEAS_EN_MM or re.search(r"\d\s*MM\b", texto_norm))) \
            or RX_UNA_PULG.search(resto):
        u = RX_UNA_PULG.search(resto)
        if u:
            medidas = [a_numero(u.group(1))]
        else:
            n = RX_NUM.search(resto)
            if n and a_numero(n.group(0)) <= 40 or (n and tipo == "TUBO"):
                medidas = [a_numero(n.group(0))]
    if not medidas:
        return out

    if linea_norm in LINEAS_EN_MM or re.search(r"\d\s*MM\b", texto_norm):
        out["unidad_medida"] = "mm"
        factor = 1.0
    else:
        out["unidad_medida"] = "pulg"
        factor = 25.4
    for k, v in zip(("a", "b", "c"), medidas):
        out[f"medida_{k}"] = v
        out[f"{k}_mm"] = round(v * factor, 2)
    if out["b_mm"] is not None and tipo in TIPOS_SECCION:
        lo, hi = sorted((out["a_mm"], out["b_mm"]))
        out["dim_key"] = f"{lo:g}x{hi:g}"
    return out


def construir_atributos(dim):
    filas = []
    for sku, texto, linea in zip(dim["sku"], dim["texto_busqueda"], dim["linea"]):
        filas.append({"sku": sku, **extraer_atributos(texto, normalizar(linea))})
    return pd.DataFrame(filas)


# ---------- Vocabulario semilla ----------
SINONIMOS = [
    # (término del vendedor, equivalente en el catálogo, departamento, línea, nota)
    ("track", "CANAL", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "Riel inferior y superior de la pared liviana"),
    ("riel", "CANAL", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "Solo en contexto de tabiquería"),
    ("estuck", "POSTE", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "Variante escrita a mano de stud"),
    ("stud", "POSTE", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "Parante vertical de la pared liviana"),
    ("parante", "POSTE", "CONSTRUCCION", "CONSTRUCCION LIVIANA", ""),
    ("furrin", "FURRING", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "Variante de furring"),
    ("furring", "FURRING", "CONSTRUCCION", "CONSTRUCCION LIVIANA", ""),
    ("durock", "LAMINA FIBROCE", "CONSTRUCCION", "LAMINAS", "Marca usada como nombre genérico de la lámina de cemento"),
    ("tablacemento", "LAMINA FIBROCE", "CONSTRUCCION", "LAMINAS", ""),
    ("galu.", "GALVANIZADO", None, None, "Abreviatura"),
    ("galv", "GALVANIZADO", None, None, "Abreviatura"),
    ("galva", "GALVANIZADO", None, None, "Abreviatura"),
    ("mil hojas", "DISCO FLAP", "FERRETERIA", "DISCOS", "Disco de láminas abrasivas"),
    ("soldadura mig", "SOLDAD MIG", "FERRETERIA", "FIJACION", "Rollo de alambre para soldadura MIG"),
    ("galvapanel", "MALLA PANEL GALVA", "ACERO", "MALLAS", ""),
    ("placa", "PLACA", "ACERO", "LAMINAS LISAS", "Placa de acero (base de columna)"),
    ("visagra", "BISAGRA", "FERRETERIA", "HERRAJES", "Error ortográfico común"),
    ("perno", "PERNO", "FERRETERIA", "TORNILLOS", "Requiere diámetro y largo"),
]
CALIBRES_MM = [  # Manufacturers' Standard Gauge para lámina de acero (referencial)
    (16, 1.519), (18, 1.214), (20, 0.912), (22, 0.759), (24, 0.607), (25, 0.531), (26, 0.455), (28, 0.378), (29, 0.343),
]

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

crudo = leer_catalogo(RUTA_CSV)
dim_producto, dim_conflictos = construir_dim_producto(crudo)
dim_atributos = construir_atributos(dim_producto)
dim_sinonimos = pd.DataFrame(SINONIMOS, columns=["termino", "equivalente", "departamento", "linea", "nota"])
dim_calibre = pd.DataFrame(CALIBRES_MM, columns=["calibre", "espesor_mm"]).assign(nota="Referencial: Manufacturers' Standard Gauge")

metricas = {
    "filas_origen": int(len(crudo)),
    "skus_unicos": int(len(dim_producto)),
    "skus_con_varias_presentaciones": int(dim_producto["presentaciones"].str.contains(r"\|", regex=True).sum()),
    "skus_con_conflicto_de_descripcion": int(dim_conflictos["sku"].nunique()),
    "con_tipo": int(dim_atributos["tipo"].notna().sum()),
    "con_medidas": int(dim_atributos["medida_a"].notna().sum()),
}
print(metricas)

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }

# CELL ********************

from datetime import datetime, timezone

DDL = {
    "dim_producto": "sku string, descripcion string, departamento string, linea string, sublinea string, presentacion string, "
                    "presentaciones string, marca string, marca_real string, detalle string, desarrollador string, texto_busqueda string",
    "dim_producto_atributos": "sku string, tipo string, acabado string, unidad_medida string, medida_a double, medida_b double, "
                              "medida_c double, a_mm double, b_mm double, c_mm double, dim_key string, longitud_m double, calibre int, grano int",
    "dim_sinonimos": "termino string, equivalente string, departamento string, linea string, nota string",
    "dim_calibre": "calibre int, espesor_mm double, nota string",
    "dim_producto_conflictos": "sku string, descripcion string, departamento string, linea string, presentacion string",
}


def a_registros(pdf, ddl):
    tipos = {p.split()[0]: p.split()[1] for p in ddl.split(",")}
    filas = []
    for rec in pdf.to_dict("records"):
        fila = []
        for col, tipo in tipos.items():
            v = rec[col]
            if v is None or (isinstance(v, float) and v != v):
                fila.append(None)
            elif tipo == "int":
                fila.append(int(v))
            elif tipo == "double":
                fila.append(float(v))
            else:
                fila.append(str(v))
        filas.append(tuple(fila))
    return filas


def guardar(pdf, nombre):
    ddl = DDL[nombre]
    sdf = spark.createDataFrame(a_registros(pdf, ddl), schema=ddl)
    sdf.write.mode("overwrite").option("overwriteSchema", "true").format("delta").saveAsTable(f"{ESQUEMA}.{nombre}")
    print(f"{ESQUEMA}.{nombre}: {sdf.count()} filas")


guardar(dim_producto, "dim_producto")
guardar(dim_atributos, "dim_producto_atributos")
guardar(dim_sinonimos, "dim_sinonimos")
guardar(dim_calibre, "dim_calibre")
guardar(dim_conflictos, "dim_producto_conflictos")

log = spark.createDataFrame(
    [(datetime.now(timezone.utc).isoformat(timespec="seconds"), RUTA_CSV, metricas["filas_origen"], metricas["skus_unicos"],
      metricas["skus_con_conflicto_de_descripcion"])],
    schema="cargado_utc string, archivo string, filas_origen int, skus_unicos int, skus_con_conflicto int",
)
log.write.mode("append").format("delta").saveAsTable(f"{ESQUEMA}.carga_log")

# METADATA ********************

# META {
# META   "language": "python",
# META   "language_group": "synapse_pyspark"
# META }
