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

## 003. Pipeline de procesamiento de listas (Function `procesarLista`)

**Decisión:** tres llamadas al modelo por lista, sin importar cuántos renglones tenga, y consultas SQL deterministas entre ellas.

| Paso | Qué hace | Modelo |
|---|---|---|
| 1. Extraer | Transcribe cada renglón (literal) y propone su lectura más probable en contexto ferretero. Recibe el vocabulario del oficio para leer mejor la letra | `extraccion` (con visión) |
| 2. Interpretar | Convierte cada renglón en una intención estructurada: tipo, acabado, medidas (como texto), calibre, grano, departamento | `seleccion` |
| 3. Buscar candidatos | SQL sobre el Lakehouse, de lo más estricto a lo más amplio, hasta 5 candidatos por renglón | (sin modelo) |
| 4. Elegir | Elige el SKU más próximo entre los candidatos y explica la diferencia | `seleccion` |
| 5. Validar | Comprueba que cada SKU exista en el catálogo y arma la propuesta | (sin modelo) |

**Lecciones de las pruebas con una lista manuscrita real:**

- **Las cuentas las hace el código, no el modelo.** El modelo calculó mal una fracción (`3/4 x 3/4` como 3.75). Ahora devuelve las medidas como texto y el código las convierte. También decide el código si el espesor es mm (número simple) o pulgadas (fracción).
- **El modelo se equivoca de línea y a veces de departamento.** Por eso en el camino por medidas solo se filtra por departamento, el departamento se corrige con el dominante del tipo de producto, y el último recurso busca sin él.
- **El orden de los intentos importa.** Un resultado basura de un filtro equivocado no debe cortar la búsqueda: se prefiere el intento estricto con tipo y medidas y se relaja de a poco.
- **Reglas de código que el modelo no hace de forma consistente:** el acabado se asume del resto de la lista solo si todos los que lo indican coinciden; un dato indispensable ausente (largo del perno, espesor, diámetro) baja la certeza a Media; si varios candidatos empatan en el mejor puntaje, la certeza nunca es Alta.
- **Resultado esperado con una lista manuscrita de 19 renglones:** todos los renglones reciben un SKU propuesto, la mayoría con certeza Media (hay una diferencia o un dato por confirmar) y unos pocos con Alta o Baja. Tarda unos 35 s.

**Límites por invocación:** 8 archivos, 60,000 caracteres de texto, 9 MB de imágenes en base64 y 200 renglones. El host de Functions corta a los 250 s.

## 004. Aplicación: revisión humana, guardado y seguridad

**Decisión:** el agente propone y el vendedor confirma. La interfaz nunca guarda sin que cada renglón tenga cantidad y artículo.

- **Flujo:** subir foto, PDF o texto, procesar, revisar la tabla (cantidad, artículo, certeza, observaciones), guardar. El historial muestra solo las cotizaciones propias.
- **Entrada:** las fotos se reducen a 1800 px y se envían como JPEG; un PDF con texto se envía como texto y uno escaneado, como imágenes de sus páginas (hasta 8). Todo ocurre en el navegador.
- **Cambiar el artículo:** un buscador consulta el catálogo desde una Function (`buscarProductos`) y anota en las observaciones que el vendedor cambió el SKU.
- **Alias del vendedor:** lo calcula la Function `guardarCotizacion` con el correo del token validado (`ctx.getClaims()`), nunca con un valor que mande el navegador. El dueño del registro es `ctx.user.id` y la política `claims.sub = owner_id` aplica en el servidor.
- **Guardado atómico en la práctica:** se crea la cabecera, luego los renglones; si un renglón falla se borra la cabecera para no dejar una cotización a medias. Cada SKU se valida contra el catálogo antes de guardar.
- **Límite conocido:** el cliente de datos de Rayfin también permite escribir con la identidad del usuario, así que un usuario técnico podría crear un registro propio con otro alias. Es información de demostración; en producción se restringe la escritura a la Function.
- **Entorno de desarrollo:** `npm run dev` crea el backend de la app en el workspace elegido con `RAYFIN_WORKSPACE_ID`, aplica el esquema de datos y regenera `types.ts`. Con Node 26 las dependencias avisan; se usa Node 24.


## 005. Pruebas con listas sintéticas y un segundo Lakehouse

**Decisión:** las pruebas de calidad usan un catálogo sintético en un segundo Lakehouse (`lh_catalogo_demo`) del mismo workspace. El catálogo real no se toca ni se publica, y la evaluación es reproducible por cualquiera que clone el repositorio.

- **Listas de prueba** (`samples/listas/`): texto pegado, foto manuscrita, foto impresa, PDF con texto y PDF escaneado, con el resultado esperado en `esperado.json`. Incluyen renglones con medida o calibre inexistente para comprobar que se proponga el SKU más próximo y quede marcado.
- **Evaluador** (`tools/evaluate-lists.mjs`): ejecuta el mismo pipeline que la Function y mide detección, cantidad, SKU, certeza Alta y renglones aproximados marcados. Resultado en `docs/resultados.md`: 44 de 44 renglones detectados, con cantidad y SKU correctos, estable en dos corridas.
- **PDF en el navegador:** el PDF con texto (10 renglones) y el escaneado (8 renglones) dieron 18 de 18 cantidades y SKUs correctos, en 21 a 26 s.
- **Mejora que salió de las pruebas:** "calibre 22" se resolvía al #20 por orden de aparición. Ahora cada candidato lleva `calibre_mm` y `dif_calibre_mm`, y la regla es que en calibres gana la menor diferencia; `inferirTipo` completa el tipo cuando el modelo lo deja vacío.
- **Regresión con la nota manuscrita real:** 19 SKUs propuestos, 4 Alta, 12 Media y 3 Baja.
- **Límite:** los modelos no son deterministas; una nueva corrida puede variar unos puntos. El evaluador sirve para detectar regresiones, no para garantizar un porcentaje fijo.
- **Host local de Functions:** `npm run dev` puede tardar unos 2.5 minutos en abrir el puerto 7071 la primera vez; no está colgado.
