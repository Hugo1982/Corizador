# Cotizador con IA sobre Microsoft Fabric (Fabric App + Foundry)

> **Datos de demostración.** Este repositorio no contiene datos reales de ningún cliente ni identificadores de ningún ambiente.
> **Estado: demostración.** Fabric Apps y Rayfin están en vista previa pública y pueden cambiar. Proyecto de ejemplo, sin garantía ni soporte.

Demo de un agente de cotizaciones para una distribuidora de ferretería y materiales. El vendedor sube una foto o un PDF con una lista de productos escrita a mano o por un proveedor. Un modelo de Azure AI Foundry extrae las líneas, la app busca el SKU más próximo en un catálogo que vive en un Lakehouse de Fabric y guarda el resultado en una tabla de cotizaciones.

## Qué resuelve

- Leer listas desordenadas: abreviaturas, medidas mixtas (pulgadas y milímetros), sinónimos regionales.
- Encontrar el artículo del catálogo que se entregaría al cliente, respetando medidas, material y función.
- Dejar siempre un SKU propuesto y una observación cuando la coincidencia no es exacta, para que el vendedor confirme.

## Resultado

Tabla `cotizacion_linea`:

| Columna | Contenido |
|---|---|
| `sku` | Código del catálogo (validado contra el catálogo) |
| `cantidad` | Cantidad pedida |
| `vendedor_alias` | Alias del usuario que inició sesión (SSO) |
| `observaciones` | Diferencias de medida, calibre, presentación o marca; ⚠️ si requiere confirmación |
| `descripcion_original`, `certeza`, `descripcion_catalogo` | Auditoría (opcionales en la interfaz) |

## Cómo se ve

Capturas con la lista y el catálogo sintéticos del repositorio (sin datos de ningún cliente). La interfaz tiene tema claro y oscuro. La app abre en la pestaña **Arquitectura**, con el diagrama interactivo y un botón para empezar una cotización.

![Pestaña de inicio con la arquitectura interactiva](docs/img/app-arquitectura.png)

| | |
|---|---|
| ![Pantalla inicial: subir foto, PDF o texto](docs/img/app-inicio.png) | ![El agente leyendo y buscando en el catálogo](docs/img/app-procesando.png) |
| **1. Subir la lista.** Foto, PDF o texto pegado. | **2. El agente trabaja.** Lee, interpreta, busca, elige y valida. |
| ![Propuesta de cotización con certeza por renglón](docs/img/app-propuesta.png) | ![Propuesta en tema oscuro](docs/img/app-propuesta-oscuro.png) |
| **3. Revisar la propuesta.** SKU, cantidad, certeza y observaciones editables. | **Tema oscuro.** Mismos datos, mismos controles. |

![Buscador para cambiar el artículo propuesto](docs/img/app-buscador.png)

## Arquitectura

![Vista general de la arquitectura](docs/img/arquitectura-general.png)

### Arquitectura interactiva

[`docs/arquitectura.html`](docs/arquitectura.html) es un diagrama animado y autocontenido (un solo archivo, sin conexión a internet ni dependencias). Tiene cuatro recorridos paso a paso, **Cotizar una lista**, **Preparar el catálogo**, **Identidad y seguridad** y **Evolución opcional** (embeddings del catálogo, no incluidos en la solución actual), una vista general, tema claro y oscuro, y cada pieza se puede seleccionar para ver qué hace.

**Descargar:** abre [`docs/arquitectura.html`](docs/arquitectura.html) en GitHub, pulsa **Download raw file** (el icono de descarga) y ábrelo con cualquier navegador. También funciona clonando el repositorio.

![Recorrido animado: buscar candidatos en el Lakehouse](docs/img/arquitectura-flujo.png)

Atajos: `←` `→` cambian de paso y la barra espaciadora reproduce o pausa. Con `?theme=dark` en la dirección abre en tema oscuro.

**En la app:** la pestaña **Arquitectura** es la página de inicio de la Fabric App. Muestra este mismo archivo incrustado (en el build se publica como `/arquitectura.html`, con `?embed=1` oculta el encabezado propio, toma el tema de la app y ajusta diagrama y panel lado a lado al alto de la ventana); `docs/arquitectura.html` sigue siendo la única fuente.

### Resumen

```mermaid
flowchart LR
  V[Vendedor - SSO] --> UI[Fabric App]
  UI -->|PDF a texto o imágenes en el navegador| F[Function procesarLista]
  F -->|1. extraer líneas| FO[Azure AI Foundry]
  F -->|2. candidatos por departamento, línea y medidas| LH[(Lakehouse: catálogo)]
  F -->|3. elegir el SKU más próximo| FO
  F -->|propuesta| UI
  UI -->|revisar y guardar| DB[(SQL Database de la app: cotizacion_linea)]
```

- Las Functions llaman a Foundry y al SQL endpoint del Lakehouse con la **identidad de la app** (la dueña del elemento de Fabric), **sin llaves**; el token del vendedor solo identifica quién llama y se usa en la base de datos de la app. En la demo esa identidad es la cuenta de quien despliega; en producción debe ser un service principal (ver `docs/decisiones.md`, decisión 009).
- El catálogo se filtra por departamento y línea antes de comparar texto, y el modelo solo elige entre candidatos.
- Las medidas se normalizan (pulgadas a milímetros, orientación del rectángulo) con una tabla de equivalencias.

## Estructura

```text
config/         Plantilla de configuración del ambiente (environment.sample.json)
cotizador-app/  Fabric App (Rayfin): Functions con el pipeline (packages/functions), datos e interfaz
infra/          Scripts parametrizados: workspace, Lakehouse, Foundry, permisos y configuración de la app
notebooks/      Carga y limpieza del catálogo (Latin-1, duplicados, atributos en mm)
samples/        Catálogo sintético y su generador
docs/           Decisiones, resultados, guion de demo y la arquitectura interactiva (arquitectura.html)
tools/          Escáner de datos sensibles, hooks y ejecución local del pipeline
```

Los prompts del modelo están en `cotizador-app/packages/functions/src/prompts.ts`.

## Requisitos

- Un tenant de Fabric con la carga de **Fabric Apps** habilitada y una capacidad activa en el workspace.
- Un recurso de Azure AI Foundry con un modelo con visión desplegado.
- Node.js 20, 22 o 24 (con Node 26 las instalaciones avisan y la extracción automática de Azure Functions Core Tools puede fallar), Azure CLI, PowerShell 7 y Azure Functions Core Tools 4.

## Configuración

1. Copia `config/environment.sample.json` a `config/local.json` (ignorado por git) y completa tus valores.
2. Ejecuta `pwsh tools/install-hooks.ps1` para activar el escáner en cada commit y push.
3. Si usas un perfil aislado de Azure CLI, define `AZURE_CONFIG_DIR` en tu sesión.
4. Aprovisiona (los scripts son idempotentes):

   ```powershell
   pwsh infra/capacity.ps1 -Action Resume   # reanuda la capacidad de Fabric (tiene costo mientras está activa)
   pwsh infra/foundry.ps1                   # grupo de recursos, Foundry, modelos y permiso sin llaves
   pwsh infra/workspace.ps1                 # workspace y Lakehouse (guarda los IDs en .local/state.json)
   ```

5. Carga el catálogo (el sintético o el tuyo; el real nunca se sube a git):

   ```powershell
   python samples/generate_synthetic_catalog.py        # genera samples/catalogo_sintetico.csv
   pwsh infra/upload-onelake.ps1 -LocalPath samples/catalogo_sintetico.csv -RemotePath catalogo/catalogo.csv
   pwsh infra/notebook.ps1 -Run                        # despliega y ejecuta el notebook de carga
   python infra/sql.py "SELECT COUNT(*) FROM dbo.dim_producto"
   ```

6. Prueba el pipeline sin desplegar la app (usa tu identidad de Azure CLI contra Foundry y el SQL endpoint):

   ```powershell
   pwsh infra/write-app-config.ps1                      # genera cotizador-app/packages/functions/src/app-config.ts (ignorado por git)
   cd cotizador-app; npm install --ignore-scripts; npm run -w @rayfin-app/functions test; cd ..
   node tools/run-pipeline-local.mjs --imagen foto-de-la-lista.png [--depurar] [--out resultado.json]
   ```

7. Pruebas con listas sintéticas (segundo Lakehouse con un catálogo de prueba, sin tocar el real):

   ```powershell
   python samples/generate_synthetic_lists.py                     # genera samples/listas/ (texto, manuscrita, impresa, PDF con texto y PDF escaneado)
   pwsh infra/workspace.ps1 -LakehouseName lh_catalogo_demo -StateKey demo
   pwsh infra/upload-onelake.ps1 -StateKey demo -LocalPath samples/catalogo_sintetico.csv -RemotePath catalogo/catalogo.csv
   pwsh infra/notebook.ps1 -StateKey demo -Name nb_carga_catalogo_demo -Run
   node tools/evaluate-lists.mjs                                   # escribe docs/resultados.md
   ```

   El evaluador mide detección, cantidad, SKU y certeza contra `samples/listas/esperado.json`. Los resultados están en [`docs/resultados.md`](docs/resultados.md).
8. Al terminar la sesión de trabajo: `pwsh infra/capacity.ps1 -Action Pause`.
9. Las decisiones de diseño están en [`docs/decisiones.md`](docs/decisiones.md).

## Usar tu propio catálogo

El catálogo real nunca se sube al repositorio. El notebook de carga acepta cualquier CSV con las columnas
`Departamento`, `Línea`, `Sublínea`, `Producto`, `Descripción Producto`, `Present.`, `Marca` y `Detalle`
(delimitado por `;` y codificación Latin-1, con o sin una fila vacía antes del encabezado) y lo convierte a las tablas que usa la app.
Con `samples/generate_synthetic_catalog.py` puedes generar un catálogo de prueba con ese formato.

## Seguridad del repositorio

Qué no se versiona y cómo se garantiza:

| No se sube | Mecanismo |
|---|---|
| IDs de tenant, suscripción, workspace o capacidad; llaves publicables; URLs del ambiente | `.gitignore`, `config/local.json` local y reglas del escáner |
| Correos corporativos y rutas locales | Reglas del escáner |
| Catálogo y documentos reales del cliente | `.gitignore` y carpeta `private/` |
| Valores exactos del ambiente de quien desarrolla | Lista local de bloqueo fuera del repositorio |

- `tools/scan-sensitive.ps1` revisa lo que se va a confirmar (`pre-commit`), el árbol y el historial completo (`pre-push`).
- El flujo `scan-sensitive` de GitHub Actions repite las reglas genéricas en cada push.
- Si el escáner no puede ejecutarse, el commit se bloquea.
- Un falso positivo se marca con `guard:allow` en la línea o con una entrada en `.guard-allowlist`.

## Licencia

[MIT](LICENSE). La carpeta `cotizador-app/` parte de una plantilla de Rayfin y conserva su propia licencia MIT (`cotizador-app/LICENSE`).

## Hoja de ruta

- [x] Fase 0: repositorio, escáner y hooks
- [x] Fase 1: Foundry, modelos y permisos
- [x] Fase 2: Lakehouse y notebook de carga
- [x] Fase 3: proyecto Rayfin y Function `procesarLista` (el contrato tipado `types.ts` se regenera con `npm run dev` en la fase 4)
- [x] Fase 4: interfaz, datos de cotizaciones y despliegue
- [x] Fase 5: pruebas con listas sintéticas
- [x] Fase 6 (parte 1): guion de demo, rediseño de la interfaz, arquitectura interactiva (también como pestaña de inicio de la app) y la evolución opcional de embeddings documentada
- [x] Fase 6 (parte 2a): licencia MIT y revisión final (escáner sobre árbol e historial, capturas sin alias real, patrones de archivos genéricos)
- [ ] Fase 6 (parte 2b): publicación (repositorio público)


