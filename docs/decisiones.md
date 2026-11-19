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


## 006. Interfaz, arquitectura interactiva y guion de demo

**Decisión:** la interfaz adopta un tema propio, claro por defecto con variante oscura, y la arquitectura se documenta con un diagrama animado de un solo archivo que se descarga del repositorio.

- **Tema.** Paleta azul con tokens de color en `global.css` (fondo, tarjetas, bordes, estados Alta, Media y Baja, degradado del encabezado). Todo el color sale de esos tokens; los componentes no llevan colores fijos. El tema oscuro cambia solo los valores de los tokens.
- **Estructura visual.** Encabezado con degradado y pestañas subrayadas, pasos del flujo (subir, revisar, guardar), tarjetas de indicadores, barra de distribución de certeza, tabla con encabezado fijo y filas por revisar resaltadas.
- **Movimiento.** Entradas suaves, panel de etapas del agente mientras se espera y confirmación animada al guardar. Se desactiva con `prefers-reduced-motion`.
- **Tailwind y el tema base.** El tema base redefine las escalas de tamaño, de espaciado y de interlineado. Por eso `leading-none`, `leading-tight` y similares no producen interlineado; se usan valores explícitos (`leading-[1.1]`).
- **Modal sobre contenedores animados.** Una animación que termina con `transform` convierte al contenedor en bloque de contención de los elementos `fixed`, y el modal no cubre la pantalla. La animación de entrada usa `backwards` para que el `transform` no persista.
- **Arquitectura interactiva** (`docs/arquitectura.html`): HTML, CSS y JavaScript en un solo archivo, sin recursos externos ni llamadas de red, con el mismo lenguaje visual. Cuatro recorridos (cotizar, preparar el catálogo, identidad y seguridad, y la evolución opcional de embeddings), vista general, tema claro y oscuro, selección de piezas y atajos de teclado. No contiene datos de clientes ni identificadores de ambiente.
- **Página de inicio de la app.** La pestaña **Arquitectura** abre por defecto y muestra ese archivo en un `iframe` del mismo origen (`/arquitectura.html?embed=1`). Un plugin de Vite lo sirve en desarrollo y lo copia al build, así `docs/arquitectura.html` sigue siendo la única fuente. En modo incrustado se oculta su encabezado y el fondo es transparente (con `color-scheme: normal` para que el `iframe` no pinte un lienzo opaco en tema oscuro). El `iframe` ocupa el alto que deja la ventana y el diagrama y el panel quedan lado a lado, sin desplazamiento vertical; la pestaña usa un ancho mayor (1760 px). Con poco alto (menos de 780 px) los pasos pasan a una fila de números para que el detalle quepa. El botón "Empezar una cotización" vive dentro del marco. La app le envía el tema y recibe el aviso de empezar por `postMessage`, validando origen y ventana.
- **Capturas.** Se generan con la lista y el catálogo sintéticos y se guardan en `docs/img/`.

## 007. Embeddings del catálogo: evolución opcional, no incluida

**Decisión:** la solución actual busca candidatos solo con SQL (atributos y tolerancias). Los embeddings del catálogo quedan documentados como evolución opcional en el recorrido "Evolución opcional" de `docs/arquitectura.html`; no se implementan.

- **Cuándo conviene.** Si las listas de cotización reales llegan con jerga, abreviaturas o descripciones libres que no se pueden convertir en atributos. Con listas claras, la búsqueda actual alcanza. La decisión depende de la complejidad de los documentos que reciba el vendedor.
- **Cómo sería.** El Lakehouse sigue siendo la fuente de verdad. El notebook de preparación agregaría un paso que genera un texto canónico por SKU, su vector con un modelo de embeddings de Foundry (otro despliegue, sin llaves) y lo guarda en una tabla derivada de la base de datos de la app, que admite `VECTOR` y `VECTOR_SEARCH`. Con unos 18 mil SKU basta la búsqueda exacta; el índice DiskANN se pospone.
- **Búsqueda híbrida.** Los candidatos del SQL se unen con los más cercanos por vector y el modelo elige entre todos. Las medidas siguen resolviéndose con SQL y tolerancias porque los vectores distinguen mal los números. La validación del SKU y la revisión humana no cambian, y un interruptor permite volver a la búsqueda actual.
- **Antes de construirlo.** Evaluar con listas representativas (el conjunto sintético ya pasa 44/44 y no mostraría mejora). Solo se implementa si mejora la precisión.
- **A validar.** Que el esquema de Rayfin admita una columna vectorial (si no, se crea por script), que `ctx.sql` solo corre en la Function desplegada, el límite de dimensiones del tipo `VECTOR` y la doble consulta (base de datos y Lakehouse) para traer los atributos.

## 008. Revisión previa a la publicación

**Decisión:** el repositorio se hace público solo después de una revisión final y con aprobación explícita de quien lo mantiene.

- **Escáner.** `tools/scan-sensitive.ps1 -All -History` sobre el árbol y todo el historial, con la lista local de bloqueo. Resultado: limpio. La autoprueba del escáner también pasa y el flujo de GitHub Actions repite las reglas genéricas.
- **Capturas.** Las capturas de la app mostraban el alias real de quien inició sesión. Se reemplazó por `demo` en las seis imágenes y no queda ningún identificador de persona en ellas. Los datos que se ven son del catálogo sintético (`DEMO-xxxxxx`).
- **Patrones de archivos.** `.gitignore` y el escáner bloquean `Productos*.csv` y `Skill.txt`, sin nombres propios de ningún cliente.
- **Licencia.** MIT en la raíz. `cotizador-app/` conserva la licencia MIT de la plantilla de Rayfin.

## 009. Identidad de la app y recomendación para producción

**Decisión:** las Functions llaman a Foundry y al SQL endpoint del Lakehouse con la **identidad de la app**, no con la del vendedor. El vendedor entra por SSO (Entra ID) y su token solo sirve para saber quién llama y para la base de datos de la app.

- **Cómo funciona.** En una Fabric App, las conexiones externas de las Functions (`ctx.Tokens.AzureAI`, `ctx.Tokens.Sql`) usan la identidad de la app, que es la dueña del elemento de Fabric. El acceso a la base de datos de la app (`ctx.getDataClient()`) usa el token del vendedor y la política `claims.sub = owner_id`.
- **Consecuencia.** No hace falta dar a los vendedores ningún rol sobre Foundry ni sobre el Lakehouse; solo acceso a la app. El catálogo es compartido, así que ver todo el catálogo con la identidad de la app es lo esperado.
- **Lo que es de demostración.** La identidad de la app es la cuenta personal de quien desplegó, y `infra/foundry.ps1` le asigna `Cognitive Services OpenAI User` como `User`. Si esa persona se va o cambia de rol, la app deja de funcionar.
- **Producción.** Que el dueño del elemento (la identidad de la app) sea un service principal y no una persona. El CLI admite desplegar como service principal (`rayfin login --service-principal`). `infra/foundry.ps1 -PrincipalObjectId <id> -PrincipalType ServicePrincipal` asigna el rol mínimo a esa identidad. Para ese principal: acceso de lectura al Lakehouse y pertenencia al workspace con el rol mínimo.
- **Credenciales.** Las del service principal van en el almacén de secretos del pipeline o como credenciales federadas, nunca en el repositorio ni en la app.
- **Atribución de consumo.** Como Foundry ve una sola identidad, el consumo por vendedor no se ve en Azure. Se registra el alias en la telemetría de la Function o se pone una puerta de enlace (por ejemplo API Management) con límites por usuario.
- **A validar en el tenant.** Que los service principals puedan usar las API de Fabric (configuración del tenant), que puedan ser dueños de un elemento de Fabric App y qué rol necesitan en el workspace. Alternativa si no es posible: una cuenta de servicio dedicada, sin buzón y con acceso condicional.
