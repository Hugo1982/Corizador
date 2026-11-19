"""Prueba local de la lógica de limpieza del notebook (sin Spark).

Uso: python notebooks/test_transform.py
     CATALOGO_CSV=<ruta> python notebooks/test_transform.py   (para probar con tu catálogo real, solo en local)
"""
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NOTEBOOK = ROOT / "nb_carga_catalogo.py"
SINTETICO = ROOT.parent / "samples" / "catalogo_sintetico.csv"

celdas = re.split(r"^# CELL \*+\s*$", NOTEBOOK.read_text(encoding="utf-8"), flags=re.M)[1:]
ns = {}
exec(compile(celdas[0], "celda-parametros", "exec"), ns)
ns["RUTA_CSV"] = os.environ.get("CATALOGO_CSV", str(SINTETICO))
for i, celda in enumerate(celdas[1:], start=2):
    if "spark." in celda:  # celdas que escriben en el Lakehouse
        continue
    exec(compile(celda, f"celda-{i}", "exec"), ns)

fallos = []


def comprobar(nombre, condicion):
    if not condicion:
        fallos.append(nombre)
        print(f"FALLA: {nombre}")


extraer = ns["extraer_atributos"]
normalizar = ns["normalizar"]


def attrs(desc, linea=""):
    return extraer(normalizar(desc), normalizar(linea))


a = attrs("TUBO INDUST GALVA 50X25X1.50MM 6MTS", "TUBO INDUSTRIAL")
comprobar("tubo industrial: tipo/acabado/unidad", (a["tipo"], a["acabado"], a["unidad_medida"]) == ("TUBO", "GALVANIZADO", "mm"))
comprobar("tubo industrial: medidas y llave sin orientación", (a["a_mm"], a["b_mm"], a["c_mm"], a["dim_key"]) == (50, 25, 1.5, "25x50"))
comprobar("tubo industrial: longitud", a["longitud_m"] == 6.0)

a = attrs('GYPSUM POSTE 4"X3.05MTS #20', "CONSTRUCCION LIVIANA")
comprobar("poste: tipo y calibre", (a["tipo"], a["calibre"]) == ("GYPSUM POSTE", 20))
comprobar("poste: 4 pulgadas a mm y longitud", (a["a_mm"], a["longitud_m"]) == (101.6, 3.05))

a = attrs('GYPSUM FURRING 2.1/2"X3.66MTS #25', "CONSTRUCCION LIVIANA")
comprobar("furring: mixto 2.1/2 = 2.5 pulg", (a["tipo"], a["medida_a"], a["calibre"]) == ("GYPSUM FURRING", 2.5, 25))

a = attrs("DISCO FLAP ZIRC 4-1/2 #120 PSF", "DISCOS")
comprobar("disco flap: diámetro, grano y sin calibre", (a["tipo"], a["medida_a"], a["grano"], a["calibre"]) == ("DISCO FLAP", 4.5, 120, None))

a = attrs("PLATINA LISA HIERRO NEGRO 1.1/2X1/4X6.00MTS", "PLATINAS")
comprobar("platina: ancho y espesor en pulgadas", (a["acabado"], a["medida_a"], a["medida_b"], a["unidad_medida"], a["longitud_m"]) == ("NEGRO", 1.5, 0.25, "pulg", 6.0))

a = attrs('TUBO GALVA C20 3/4" 18X2.34MM 6MTS', "TUBO REDONDO")
comprobar("tubo redondo: mm", (a["a_mm"], a["b_mm"], a["unidad_medida"]) == (18, 2.34, "mm"))

a = attrs("MALLA PANEL GALVA 2.50 X 2.03 (4MM)", "MALLAS")
comprobar("malla: sin conversión de unidades dudosa", (a["tipo"], a["a_mm"]) == ("MALLA", None))

a = attrs("PLACA H.N 15X15CM 1/4 C/PERFORACIONES", "LAMINAS LISAS")
comprobar("placa: centímetros a mm, espesor en pulgadas y llave", (a["a_mm"], a["b_mm"], a["c_mm"], a["dim_key"]) == (150, 150, 6.35, "150x150"))

a = attrs("LAMINA FIBROCE 1.22X2.44MTS 25MM DUROCK", "LAMINAS")
comprobar("lámina: formato en mm y espesor", (a["a_mm"], a["b_mm"], a["c_mm"]) == (1220, 2440, 25))

a = attrs("PERNO D/ANILLO NAT C/TUER #N221-283 3/8X6", "FIJACION")
comprobar("perno: diámetro x largo, sin llave de orientación ni confundir códigos", (a["medida_a"], a["medida_b"], a["dim_key"]) == (0.375, 6, None))

a = attrs("TUBO NEGRO REDONDO CTE 12X6.00MT", "TUBO REDONDO")
comprobar("tubo redondo: diámetro único en mm", (a["a_mm"], a["unidad_medida"], a["longitud_m"]) == (12, "mm", 6.0))

dim, atr, conf = ns["dim_producto"], ns["dim_atributos"], ns["dim_conflictos"]
comprobar("SKU único en dim_producto", dim["sku"].is_unique)
comprobar("atributos 1:1 con productos", len(atr) == len(dim) and set(atr["sku"]) == set(dim["sku"]))
comprobar("sin SKU vacío", (dim["sku"] != "").all())
comprobar("hay presentaciones múltiples consolidadas", ns["metricas"]["skus_con_varias_presentaciones"] > 0)
comprobar("marca_real vacía cuando la marca es GENERAL o el nombre de la línea",
          dim.loc[dim["marca"].str.upper() == "GENERAL", "marca_real"].isna().all())

print(ns["metricas"])
if fallos:
    print(f"{len(fallos)} prueba(s) fallaron")
    sys.exit(1)
print("Pruebas OK")
