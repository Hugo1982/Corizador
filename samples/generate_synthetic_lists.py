"""Genera listas de prueba SINTÉTICAS (texto, hoja manuscrita simulada, hoja impresa y PDF) con sus respuestas esperadas.

Cada renglón se define por la frase que escribiría un vendedor y por el artículo del catálogo sintético que debería
proponerse (por su descripción exacta). Los SKU se resuelven contra samples/catalogo_sintetico.csv.

Salida en samples/listas/:
  lista_01_texto.txt            lista tipeada con vocabulario del oficio y medidas mixtas
  lista_02_manuscrita.png       hoja simulada con letra manuscrita, rayas y ligera inclinación
  lista_03_impresa.png          pedido impreso de un proveedor
  lista_04_texto.pdf            PDF con capa de texto
  lista_05_escaneada.pdf        PDF solo imagen (escaneado)
  esperado.json                 respuestas esperadas por lista

Requisitos: Pillow y fpdf2. Usa fuentes del sistema (Ink Free y Arial en Windows).
Uso: python samples/generate_synthetic_lists.py
"""
import csv
import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

RAIZ = Path(__file__).resolve().parent
SALIDA = RAIZ / "listas"
FUENTES = Path("C:/Windows/Fonts")


def catalogo():
    filas = list(csv.reader(open(RAIZ / "catalogo_sintetico.csv", encoding="latin-1", newline=""), delimiter=";"))[2:]
    return {f[5]: f[4] for f in filas}


CAT = catalogo()


def sku(desc):
    if desc not in CAT:
        raise SystemExit(f"El catálogo sintético no tiene: {desc}")
    return CAT[desc]


# (cantidad, frase, [descripciones aceptables], aproximada)
L1 = [
    (10, "tubos de 2 x 2 x 1.8 galv.", ["TUBO ESTRUC GALVA 50X50X1.80MM 6MTS", "TUBO INDUST GALVA 50X50X1.80MM 6MTS"], False),
    (6, "tubos de 3 x 3 x 1.5 galvanizado", ["TUBO ESTRUC GALVA 72X72X1.50MM 6MTS"], False),
    (12, "tubos de 1 x 2 x 1.5 galu.", ["TUBO INDUST GALVA 50X25X1.50MM 6MTS"], False),
    (8, "tubo 3/4 x 3/4 x 1.5 galv", ["TUBO INDUST GALVA 18X18X1.50MM 6MTS"], False),
    (4, "tubos 1x3x1.5 galv.", ["TUBO INDUST GALVA 25X75X1.50MM 6MTS"], False),
    (5, "tubos de 2 x 2 x 2 galv.", ["TUBO ESTRUC GALVA 50X50X1.80MM 6MTS", "TUBO INDUST GALVA 50X50X1.80MM 6MTS"], True),
    (20, "platinas de 1 x 1/4 x 6 m", ["PLATINA LISA HIERRO NEGRO 1X1/4X6.00MTS"], False),
    (5, "angulares de 2 x 3/16 hierro negro", ["ANGULAR HIERRO NEGRO 2X3/16X6.00MTS"], False),
    (8, 'track de 4 pulgadas calibre 25', ['GYPSUM CANAL 4"X3.05MTS #25'], False),
    (20, 'stud de 4" cal 20', ['GYPSUM POSTE 4"X3.05MTS #20'], False),
    (8, 'track de 4" calibre 22', ['GYPSUM CANAL 4"X3.05MTS #20'], True),
    (10, "discos mil hojas grano 80 de 4 1/2", ["DISCO FLAP ZIRC 4-1/2 #80 PSF"], False),
    (36, 'pernos de 1/2 x 3" galvanizados con tuerca', ['PERNO HEX GALV 1/2X3" UNC C/TUERCA'], False),
    (2, "rollos de soldadura mig 0.9 de 5 kilos", ["SOLDAD MIG 0.9 70S-6 RLL 5KG"], False),
    (11, "mallas galvapanel 2.50 x 2.03", ["MALLA PANEL GALVA 2.50 X 2.03 (4MM)"], False),
    (6, "laminas durock de 12 mm", ["LAMINA FIBROCE 1.22X2.44MTS 12MM DUROCK", "LAMINA GYPSUM 1.22X2.44MTS 12MM DUROCK AMERICANO"], False),
    (3, "arena para gatos de 10 kg", ["ARENA SANITARIA P/GATOS 10KG"], False),
    (2, "metros cubicos de arena lavada", ["ARENA LAVADA"], False),
    (4, "bisagras de 3 pulgadas doradas", ["BISAGRA 3 DORADA"], False),
    (30, "cemento gris fuerte de 50 kg", ["CEMENTO GRIS FUERTE 50KG"], False),
    (3, "rollos de cable thhn #12 negro", ["CABLE THHN #12 NEGRO 100MTS"], False),
    (2, "galones de pintura latex blanco", ["PINTURA LATEX BLANCO 1 GL"], False),
]

L2 = [
    (8, 'track de 4" calibre 29', ['GYPSUM CANAL 4"X3.05MTS #29'], False),
    (20, 'estuck de 4" calibre 25', ['GYPSUM POSTE 4"X3.05MTS #25'], False),
    (22, "tubos de 3/4 x 3/4 x 1.5 galv.", ["TUBO INDUST GALVA 18X18X1.50MM 6MTS"], False),
    (4, "tubos de 3 x 3 x 1.8 galv.", ["TUBO ESTRUC GALVA 72X72X1.80MM 6MTS"], False),
    (7, "tubos de 1 x 2 x 1.5 galv.", ["TUBO INDUST GALVA 50X25X1.50MM 6MTS"], False),
    (12, "tubos de 1 x 1 x 1.5 galv.", ["TUBO INDUST GALVA 25X25X1.50MM 6MTS"], False),
    (4, 'discos mil hojas grano 120 de 7"', ["DISCO FLAP ZIRC 7 #120 PSF"], False),
    (11, "mallas galvapanel", ["MALLA PANEL GALVA 2.50 X 2.03 (4MM)", "MALLA PANEL GALVA (SEGURIDAD) 2.90X2.10 (4MM)"], True),
    (30, "cemento gris 50 kg", ["CEMENTO GRIS FUERTE 50KG"], False),
    (15, "platinas 1 x 3/8", ["PLATINA LISA HIERRO NEGRO 1X3/8X6.00MTS"], False),
    (2, "rollo de soldadura mig 0.8 sin gas", ["SOLDAD MIG 0.8 2LB NO GAS"], False),
    (6, 'bisagras de 4" galv pin 3/8', ["BISAGRA 4 GALV PIN 3/8"], False),
]

L3 = [
    (24, "TUBO CUADRADO GALVANIZADO 1\" X 1\" CAL 1.5MM", ["TUBO INDUST GALVA 25X25X1.50MM 6MTS"], False),
    (10, "TUBO RECTANGULAR GALV. 2\" X 1\" 1.5MM", ["TUBO INDUST GALVA 50X25X1.50MM 6MTS"], False),
    (6, "TUBO ESTRUCTURAL GALV 4\" X 4\" 1.5 MM", ["TUBO ESTRUC GALVA 100X100X1.50MM 6MTS"], False),
    (12, "ANGULAR HIERRO NEGRO 1 1/2\" X 1/4\"", ["ANGULAR HIERRO NEGRO 1.1/2X1/4X6.00MTS"], False),
    (18, "PLATINA LISA 1\" X 1/8\" X 6 M", ["PLATINA LISA HIERRO NEGRO 1X1/8X6.00MTS"], False),
    (9, "DISCO FLAP 4 1/2\" GRANO 60", ["DISCO FLAP ZIRC 4-1/2 #60 PSF"], False),
    (50, "PERNO HEXAGONAL GALV. 1/2\" X 2\" C/TUERCA", ['PERNO HEX GALV 1/2X2" UNC C/TUERCA'], False),
    (5, "SOLDADURA MIG 0.9 MM ROLLO 5 KG", ["SOLDAD MIG 0.9 70S-6 RLL 5KG"], False),
    (3, "TUBO EMT 3/4\" 3.05 M", ['TUBO EMT 3/4" 3.05MTS'], False),
    (4, "ANTICORROSIVO GRIS GALON", ["ANTICORROSIVO GRIS 1 GL"], False),
]

L4 = L1[:10]
L5 = [
    (14, "tubos de 1 x 1 x 1.5 galv.", ["TUBO INDUST GALVA 25X25X1.50MM 6MTS"], False),
    (6, "tubos de 2 x 2 x 1.8 galv.", ["TUBO ESTRUC GALVA 50X50X1.80MM 6MTS", "TUBO INDUST GALVA 50X50X1.80MM 6MTS"], False),
    (9, 'canal de 4" calibre 25', ['GYPSUM CANAL 4"X3.05MTS #25'], False),
    (9, 'poste de 4" calibre 25', ['GYPSUM POSTE 4"X3.05MTS #25'], False),
    (3, "mallas galvapanel 2.90 x 2.10 seguridad", ["MALLA PANEL GALVA (SEGURIDAD) 2.90X2.10 (4MM)"], False),
    (8, "cemento gris 50 kg", ["CEMENTO GRIS FUERTE 50KG"], False),
    (2, "martillo de una 16 oz", ["MARTILLO UNA 16OZ"], False),
    (3, "cable thhn #14 rojo", ["CABLE THHN #14 ROJO 100MTS"], False),
]


def esperado(lineas):
    return [{"cantidad": c, "texto": f, "skus": [sku(d) for d in ds], "aproximada": ap} for c, f, ds, ap in lineas]


def hoja_manuscrita(lineas, ruta, semilla):
    rng = random.Random(semilla)
    ancho, alto = 900, 140 + 62 * len(lineas) + 120
    img = Image.new("RGB", (ancho, alto), (243, 238, 224))
    d = ImageDraw.Draw(img)
    for y in range(110, alto, 62):
        d.line([(0, y), (ancho, y)], fill=(176, 190, 205), width=2)
    d.line([(95, 0), (95, alto)], fill=(220, 150, 150), width=2)
    fuente = ImageFont.truetype(str(FUENTES / "Inkfree.ttf"), 40)
    for i, (cant, frase, *_ ) in enumerate(lineas):
        y = 70 + 62 * i + rng.randint(-4, 4)
        tinta = (28 + rng.randint(0, 20), 38 + rng.randint(0, 20), 105 + rng.randint(0, 40))
        d.text((24 + rng.randint(0, 8), y), str(cant), font=fuente, fill=tinta)
        d.text((112 + rng.randint(0, 10), y), frase, font=fuente, fill=tinta)
    img = img.rotate(rng.uniform(-1.4, 1.4), resample=Image.BICUBIC, fillcolor=(243, 238, 224), expand=True)
    img = img.filter(ImageFilter.GaussianBlur(0.7))
    pix = img.load()
    for _ in range(ancho * alto // 40):
        x, y = rng.randrange(img.width), rng.randrange(img.height)
        v = rng.randint(-14, 14)
        r, g, b = pix[x, y]
        pix[x, y] = (max(0, min(255, r + v)), max(0, min(255, g + v)), max(0, min(255, b + v)))
    img.save(ruta)


def hoja_impresa(lineas, ruta):
    ancho, alto = 1000, 220 + 52 * len(lineas) + 100
    img = Image.new("RGB", (ancho, alto), "white")
    d = ImageDraw.Draw(img)
    titulo = ImageFont.truetype(str(FUENTES / "arial.ttf"), 34)
    texto = ImageFont.truetype(str(FUENTES / "arial.ttf"), 25)
    d.text((40, 30), "PEDIDO DE MATERIALES", font=titulo, fill="black")
    d.text((40, 85), "Obra: Bodega norte    Fecha: 19/11/2026    Ref. 0045", font=texto, fill=(80, 80, 80))
    d.rectangle([(40, 140), (ancho - 40, 140 + 44)], fill=(225, 230, 240))
    d.text((52, 148), "CANT.", font=texto, fill="black")
    d.text((160, 148), "DESCRIPCION", font=texto, fill="black")
    for i, (cant, frase, *_ ) in enumerate(lineas):
        y = 200 + 52 * i
        d.text((60, y), str(cant), font=texto, fill="black")
        d.text((160, y), frase, font=texto, fill="black")
        d.line([(40, y + 40), (ancho - 40, y + 40)], fill=(210, 210, 210), width=1)
    d.text((40, alto - 60), "Gracias por su preferencia", font=texto, fill=(120, 120, 120))
    img.save(ruta)


def pdf_con_texto(lineas, ruta):
    from fpdf import FPDF

    pdf = FPDF()
    pdf.add_page()
    pdf.add_font("Arial", "", str(FUENTES / "arial.ttf"))
    pdf.set_font("Arial", size=16)
    pdf.cell(0, 12, "Pedido de materiales", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Arial", size=12)
    pdf.cell(0, 8, "Cant.   Descripción", new_x="LMARGIN", new_y="NEXT")
    for cant, frase, *_ in lineas:
        pdf.cell(0, 8, f"{cant}   {frase}", new_x="LMARGIN", new_y="NEXT")
    pdf.output(str(ruta))


def main():
    SALIDA.mkdir(exist_ok=True)
    (SALIDA / "lista_01_texto.txt").write_text("\n".join(f"{c} {f}" for c, f, *_ in L1) + "\n", encoding="utf-8")
    hoja_manuscrita(L2, SALIDA / "lista_02_manuscrita.png", semilla=7)
    hoja_impresa(L3, SALIDA / "lista_03_impresa.png")
    pdf_con_texto(L4, SALIDA / "lista_04_texto.pdf")
    tmp = SALIDA / "_tmp_escaneo.png"
    hoja_manuscrita(L5, tmp, semilla=11)
    Image.open(tmp).convert("RGB").save(SALIDA / "lista_05_escaneada.pdf", "PDF", resolution=150)
    tmp.unlink()
    datos = {
        "lista_01_texto.txt": esperado(L1),
        "lista_02_manuscrita.png": esperado(L2),
        "lista_03_impresa.png": esperado(L3),
        "lista_04_texto.pdf": esperado(L4),
        "lista_05_escaneada.pdf": esperado(L5),
    }
    (SALIDA / "esperado.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Listas generadas en", SALIDA)
    for nombre, lineas in datos.items():
        print(f"  {nombre}: {len(lineas)} renglones")


if __name__ == "__main__":
    main()
