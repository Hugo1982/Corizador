# Decisiones de diseño

## 001. Modelo para extraer las líneas de una lista

**Prueba:** foto de una lista manuscrita de 19 renglones (uno sin cantidad), con medidas en pulgadas, abreviaturas y letra difícil.
La transcripción de referencia se hizo a mano; los modelos se llamaron con Microsoft Entra (sin llaves) y salida estructurada.

| Modelo | Cantidades correctas | Medidas correctas | Observaciones |
|---|---|---|---|
| gpt-5.4 | 19/19 | 18/19 | Deja la cantidad en `null` cuando falta. Marca como dudosos los renglones difíciles (`legible=false`) |
| gpt-4o | 18/19 | 17/19 | Leyó `4"` como `6"` en dos renglones e inventó una cantidad en el renglón que no la traía |

**Decisión:** `gpt-5.4` para extraer. `gpt-5.4-mini` para elegir el SKU (se valida en la fase 3).

**Consecuencias para el diseño:**

- El extractor transcribe lo que ve, sin interpretar. Las letras mal leídas (por ejemplo "furrin" como "turrin") las resuelve el paso de emparejamiento con el contexto del catálogo.
- Los separadores de medidas llegan como `x`, `×` o `y`. Se normalizan en código antes de comparar con el catálogo.
- Los renglones con `legible=false` se muestran en la interfaz con ⚠️ y piden confirmación.
- Una cantidad en `null` nunca se rellena: la interfaz la pide al vendedor.

## 002. Modelo de datos del catálogo y búsqueda de candidatos

**Decisión:** el catálogo se limpia y enriquece con reglas deterministas en el notebook (`notebooks/nb_carga_catalogo.py`). El modelo de lenguaje no toca el catálogo: solo elige entre los candidatos que devuelve SQL.

| Tabla | Para qué sirve |
|---|---|
| `dim_producto` | Un renglón por SKU. Si el mismo SKU aparece con varias presentaciones (por ejemplo UND y METRO) se conserva la principal y las demás quedan en `presentaciones` |
| `dim_producto_atributos` | Tipo, acabado, medidas en la unidad original y en mm, longitud, calibre y grano extraídos de la descripción |
| `dim_sinonimos` | Vocabulario del oficio: *track* = canal, *stud* = poste, *furrin* = furring, *mil hojas* = disco flap |
| `dim_calibre` | Calibre de lámina a espesor en mm (referencial), para elegir el calibre más próximo por espesor y no por número |
| `dim_producto_conflictos` | SKUs con descripciones distintas: se revisan a mano |

**Reglas de medidas:**

- Pulgadas a mm con tolerancia del 6 % (3/4" = 19.05 mm encuentra un tubo de 18 mm).
- En perfiles de sección rectangular la orientación no importa: 1x2 y 2x1 comparten la llave `25x50`.
- En pernos y tornillos el orden sí importa (diámetro por largo), por eso no llevan llave de orientación.
- Las placas vienen en cm y las láminas en metros con el espesor en mm; el notebook las convierte a mm.

**Límites conocidos:**

- Los atributos se extraen para las familias estructurales, tornillería, abrasivos y herrajes. El resto de los artículos se busca por texto, siempre dentro de su departamento y línea.
- Algunas descripciones del catálogo traen errores de captura (por ejemplo `3/8X4` escrito como `38X4`); se muestran tal cual.

**Verificación:** `python notebooks/test_transform.py` prueba la lógica sin Spark. Con `CATALOGO_CSV=<ruta>` se prueba contra un catálogo propio sin subirlo al repositorio.
