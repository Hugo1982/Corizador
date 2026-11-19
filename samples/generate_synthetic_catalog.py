"""Genera un catálogo SINTÉTICO de ferretería con el mismo formato que usa el notebook de carga.

Formato de salida: delimitado por ';', codificación Latin-1, una primera fila vacía y luego el encabezado
(Desarrollador;Departamento;Línea;Sublínea;Producto;Descripción Producto;Present.;Marca;Detalle).
Los códigos son inventados (DEMO-000001...) y las descripciones siguen convenciones comunes del sector.
Es determinista: la misma semilla produce el mismo archivo.

Uso: python samples/generate_synthetic_catalog.py [salida.csv]
"""
import csv
import random
import sys
from pathlib import Path

rng = random.Random(42)
rows = []


def add(dev, dep, lin, sub, desc, pres="UND", marca=None, detalle="COMPRA/VENTA"):
    rows.append({"dev": dev, "dep": dep, "lin": lin, "sub": sub, "desc": desc,
                 "pres": pres, "marca": marca if marca is not None else lin, "det": detalle})


# --- Acero: tubería estructural e industrial (medidas en mm) ---
for acab in ("GALVA", "NEGRO"):
    for a, b in [(50, 50), (72, 72), (100, 100), (150, 150), (48, 72), (48, 96), (50, 150), (100, 150), (100, 200)]:
        for e in rng.sample([1.20, 1.50, 1.80, 2.38, 3.17], 3):
            add("CATEG. ACERO", "ACERO", "TUBO ESTRUCTURAL", "TUBO ESTRUCTURAL",
                f"TUBO ESTRUC {acab} {a}X{b}X{e:.2f}MM 6MTS")
    for a, b in [(12, 12), (18, 18), (25, 25), (31, 31), (38, 38), (50, 25), (38, 25), (25, 75), (50, 50)]:
        for e in (1.20, 1.50, 1.80):
            if acab == "GALVA" and a == 12:
                continue
            add("CATEG. ACERO", "ACERO", "TUBO INDUSTRIAL", "TUBO INDUSTRIAL",
                f"TUBO INDUST {acab} {a}X{b}X{e:.2f}MM 6MTS", marca=rng.choice(["TUBO INDUSTRIAL", "GENERAL", "ACEROS DEMO"]))
add("CATEG. ACERO", "ACERO", "TUBO INDUSTRIAL", "TUBO INDUSTRIAL", "TUBO INDUST NEGRO 25X50X1.80MM 6MTS")
add("CATEG. ACERO", "ACERO", "TUBO REDONDO", "TUBO REDONDO", 'TUBO GALVA C20 3/4" 18X2.34MM 6MTS')
add("CATEG. ACERO", "ACERO", "TUBO REDONDO", "TUBO REDONDO", 'TUBO GALVA P/MALLA 3/4" 18X1.50MM 6MTS')

# --- Acero: platinas, angulares, placas, mallas, varilla (medidas en pulgadas) ---
for w in ("1", "1.1/2", "2", "3"):
    for t in ("1/8", "3/16", "1/4", "3/8"):
        add("CATEG. ACERO", "ACERO", "PLATINAS", "PLATINAS", f"PLATINA LISA HIERRO NEGRO {w}X{t}X6.00MTS")
for w in ("1", "1.1/2", "2", "3"):
    for t in ("1/8", "3/16", "1/4"):
        add("CATEG. ACERO", "ACERO", "ANGULARES", "ANGULARES", f"ANGULAR HIERRO NEGRO {w}X{t}X6.00MTS")
for n in (15, 20, 25, 30):
    for t in ("3/16", "1/4"):
        for perf in ("C/PERFORACIONES", "S/PERFORACIONES"):
            add("CATEG. ACERO", "ACERO", "LAMINAS LISAS", "PLACAS", f"PLACA H.N {n}X{n}CM {t} {perf}", marca="PLACA HIERRO NEGRO")
for desc in ("MALLA PANEL GALVA 2.50 X 2.03 (4MM)", "MALLA PANEL GALVA (SEGURIDAD) 2.90X2.10 (4MM)",
             "MALLA PANEL VERDE 2.50X2.00 4MM", "MALLA CICLON GALVA #10 55X55 1.50MTS", "MALLA CICLON GALVA #10 55X55 2.00MTS",
             "MALLA ELECTRO 1.50M (140X48)(4Y5)(3.80MM)", "MALLA ELECTRO 2M (190X48)(4Y7)(3.80MM)"):
    add("CATEG. ACERO", "ACERO", "MALLAS", "MALLAS", desc, pres="METRO" if "CICLON" in desc else "UND")
for d in ("3/8", "1/2", "5/8", "3/4"):
    add("CATEG. ACERO", "ACERO", "VARILLA", "VARILLA CORRUGADA", f"VARILLA CORRUGADA {d}X6.00MTS GRADO 40")

# --- Construcción liviana y láminas ---
for w in ('1 5/8"', '2.1/2"', '3"', '4"'):
    for cal in (20, 25, 29):
        for tipo, largo in (("CANAL", "3.05"), ("POSTE", "3.05")):
            add("CATEG. CONSTRUCCION", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "ESTRUCTURA PARA PARED LIVIANA",
                f"GYPSUM {tipo} {w}X{largo}MTS #{cal}")
for w, cal in (('2.1/2"', 20), ('2.1/2"', 25), ('1.1/2"', 25)):
    add("CATEG. CONSTRUCCION", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "ESTRUCTURA PARA PARED LIVIANA",
        f"GYPSUM FURRING {w}X3.66MTS #{cal}")
add("CATEG. CONSTRUCCION", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "ESTRUCTURA PARA PARED LIVIANA", 'GYPSUM FURRING 1" X 1" X 6.00MTS PLAST')
for desc in ("LAMINA FIBROCE 1.22X2.44MTS 25MM DUROCK", "LAMINA FIBROCE 1.22X2.44MTS 12MM DUROCK",
             "LAMINA GYPSUM 1.22X2.44MTS 12MM DUROCK AMERICANO", "LAMINA GYPSUM 1.22X2.44MTS 12MM ESTANDAR",
             "LAMINA GYPSUM RESISTENTE HUMEDAD 1.22X2.44MTS 12MM", "LAMINA FIBROCEMENTO LISA 1.22X2.44MTS 8MM"):
    add("CATEG. CONSTRUCCION", "CONSTRUCCION", "LAMINAS", "LAMINAS", desc)
add("CATEG. CONSTRUCCION", "CONSTRUCCION", "CONSTRUCCION LIVIANA", "CINTAS Y MALLAS PARA GYPSUM", "CINTA P/JUNTA DUROCK 4X75X23M")

# --- Ferretería: discos, tornillería, herrajes, soldadura ---
for d in ("4-1/2", "7"):
    for g in (40, 60, 80, 120):
        add("CATEG. FERRETERIA 01", "FERRETERIA", "DISCOS", "DISCOS FLAP", f"DISCO FLAP ZIRC {d} #{g} PSF", marca=rng.choice(["ABRASIVOS DEMO", "GENERAL"]))
add("CATEG. FERRETERIA 01", "FERRETERIA", "DISCOS", "DISCOS DE CORTE", 'DISCO CORTE METAL 4-1/2X1/16', marca="ABRASIVOS DEMO")
add("CATEG. FERRETERIA 01", "FERRETERIA", "DISCOS", "DISCOS DE DESBASTE", 'DISCO DESBASTE 7X1/4', marca="ABRASIVOS DEMO")
for diam in ("3/8", "1/2", "5/8"):
    for largo in ('1.1/2"', '2"', '3"', '4"'):
        add("CATEG. FERRETERIA 01", "FERRETERIA", "TORNILLOS", "PERNOS", f'PERNO HEX GALV {diam}X{largo} UNC C/TUERCA', marca="FIJA-MAX")
for desc in ('PERNO CARRUAJE 3/8X3" GALV', 'TORNILLO ANCLAJE C/C #1/2X3" 2UND', 'TORNILLO ANCLAJE C/C #1/2X4" 2UND',
             'TORNILLO P/LAMINA #10X1" PUNTA BROCA', 'TORNILLO GYPSUM #6X1.1/4" PTE 1KG'):
    add("CATEG. FERRETERIA 01", "FERRETERIA", "TORNILLOS", "TORNILLOS VARIOS", desc, marca="FIJA-MAX")
for desc in ("BISAGRA 2X3/16 PIN 1/2 B25", "BISAGRA 3 DORADA", "BISAGRA 2.1/2 CROMADA", "BISAGRA 4 GALV PIN 3/8", "BISAGRA PIVOTE 3/8 GALV"):
    add("CATEG. FERRETERIA 02", "FERRETERIA", "HERRAJES", "BISAGRAS", desc, pres="PARES", marca="HERRAJES DEMO")
for desc in ("SOLDAD MIG 0.8 2LB NO GAS", "SOLDAD MIG 0.9 70S-6 RLL 5KG", "SOLDAD ELECTRODO E6013 3/32 1KG", "SOLDAD ELECTRODO E6011 1/8 1KG",
             "ANTORCHA SOLDAR MIG MB-15"):
    add("CATEG. FERRETERIA 01", "FERRETERIA", "FIJACION", "SOLDADURA", desc, marca="SOLDA-DEMO")

# --- Otros departamentos (sirven para probar el filtro por Departamento y Línea) ---
add("CATEG. CONSTRUCCION", "CONSTRUCCION", "AGREGADOS", "ARENA", "ARENA LAVADA", pres="M³")
add("CATEG. CONSTRUCCION", "CONSTRUCCION", "AGREGADOS", "PIEDRA", "PIEDRA QUEBRADA 3/4", pres="M³")
add("CATEG. CONSTRUCCION", "CONSTRUCCION", "AGREGADOS", "LASTRE", "LASTRE", pres="M³")
add("CATEG. CONSTRUCCION", "CONSTRUCCION", "CEMENTO", "CEMENTO", "CEMENTO GRIS FUERTE 50KG", marca="CEMENTOS DEMO")
add("CATEG. HOGAR", "HOGAR", "MASCOTAS", "HIGIENE", "ARENA SANITARIA P/GATOS 10KG", marca="MASCOTAS DEMO")
add("CATEG. HOGAR", "HOGAR", "DECORACION", "JARDIN", "PIEDRA DECORATIVA P/MACETA 2KG", marca="DECO DEMO")
add("CATEG. HOGAR", "HOGAR", "DECORACION", "MACETAS", "MACETA PLASTICA 30CM")
for i, (diam, colr) in enumerate([("12", "NEGRO"), ("14", "ROJO"), ("12", "BLANCO"), ("10", "NEGRO")]):
    add("CATEG. ELECTRICO", "ELECTRICO", "CABLES", "CABLE THHN", f"CABLE THHN #{diam} {colr} 100MTS", pres="ROLLO", marca="CABLES DEMO")
for d in ("1/2", "3/4", "1"):
    add("CATEG. ELECTRICO", "ELECTRICO", "EMT", "TUBO EMT", f'TUBO EMT {d}" 3.05MTS', marca="EMT DEMO")
for desc in ("PINTURA LATEX BLANCO 1 GL", "PINTURA LATEX GRIS 1 GL", "ANTICORROSIVO GRIS 1 GL", "ESMALTE NEGRO 1/4 GL", "THINNER 1 GL"):
    add("CATEG. PINTURAS", "PINTURAS", "PINTURAS", "ACABADOS", desc, pres="GALON" if "1 GL" in desc else "1/4 GL", marca="PINTURAS DEMO")
for desc in ("MARTILLO UNA 16OZ", "ALICATE UNIVERSAL 8", "CINTA METRICA 5MTS", "NIVEL DE BURBUJA 24", "ESCUADRA ACERO 12"):
    add("CATEG. FERRETERIA 01", "FERRETERIA", "HERRAMIENTAS MANUALES", "HERRAMIENTAS", desc, marca=rng.choice(["GENERAL", "HERRAMIENTAS DEMO"]))

# Códigos inventados y algunos SKUs vendidos en dos presentaciones (UND y METRO)
for n, r in enumerate(rows, start=1):
    r["sku"] = f"DEMO-{n:06d}"
extra = []
for r in rows:
    if r["lin"] in ("PLATINAS", "ANGULARES") and rng.random() < 0.5:
        extra.append({**r, "pres": "METRO", "det": "VENTA"})
rows.extend(extra)


def main(out_path):
    out = Path(out_path)
    with out.open("w", encoding="latin-1", newline="") as f:
        w = csv.writer(f, delimiter=";", quotechar='"', quoting=csv.QUOTE_MINIMAL, lineterminator="\r\n")
        w.writerow([""] * 9)
        w.writerow(["Desarrollador", "Departamento", "Línea", "Sublínea", "Producto", "Descripción Producto", "Present.", "Marca", "Detalle"])
        for r in rows:
            w.writerow([r["dev"], r["dep"], r["lin"], r["sub"], r["sku"], r["desc"], r["pres"], r["marca"], r["det"]])
    print(f"{len(rows)} filas ({len({r['sku'] for r in rows})} SKUs) -> {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name("catalogo_sintetico.csv"))
