# Guion de demostración

Duración: 15 a 20 minutos. Público: equipo técnico y de ventas de una distribuidora que hoy cotiza a mano a partir de listas en foto, PDF o mensajes.

## Idea central

> Los datos de productos ya están en Fabric. El agente solo agrega lectura (Foundry) y búsqueda (Lakehouse). El vendedor confirma; nada se guarda sin una persona.

## Antes de empezar (10 minutos antes)

1. Reanudar la capacidad de Fabric: `pwsh infra/capacity.ps1 -Action Resume`.
2. Abrir la app desplegada con el perfil del navegador del ambiente de demostración y entrar con la cuenta de la demo. Abre en la pestaña **Arquitectura**.
3. Dejar a la mano una lista de ejemplo (foto manuscrita o PDF). Para una demo sin datos reales, usar las de `samples/listas/`.
4. Hacer una corrida previa para calentar los modelos y confirmar que todo responde.

## Recorrido

### 1. El problema (2 min)

- Mostrar una nota a mano o un PDF de un proveedor: abreviaturas, medidas mixtas (pulgadas y milímetros), sinónimos regionales.
- Pregunta al público: ¿cuánto tarda hoy una persona en convertir esto en una cotización?

### 2. La arquitectura en un vistazo (3 min)

En la pestaña **Arquitectura** de la app (la misma página que `docs/arquitectura.html`):

- **Vista general:** navegador, Functions de la Fabric App, Foundry, Lakehouse y base de datos de la app.
- Recorrido **Cotizar una lista**, pasos 3 a 7: extraer con visión, interpretar, buscar candidatos con SQL, elegir y validar.
- Mensaje: el modelo no inventa SKU. Elige solo entre candidatos que el código encontró en el catálogo.

### 3. Demostración en vivo (6 min)

1. Pulsar **Empezar una cotización** (o la pestaña **Nueva cotización**) y subir la foto o el PDF. Mientras trabaja (20 a 40 s), señalar las etapas del agente.
2. Revisar la propuesta:
   - Los **KPI** y la barra de certeza resumen la lista.
   - Los renglones en ámbar piden revisión; las observaciones explican la diferencia (por ejemplo, 18 mm contra 3/4").
   - Siempre hay un SKU propuesto; nunca "no disponible".
3. **Cambiar artículo** en un renglón: buscar en el catálogo completo y ver cómo queda anotado en las observaciones.
4. **Guardar cotización:** SKU, cantidad, alias del vendedor (sale del inicio de sesión) y observaciones.
5. **Mis cotizaciones:** cada vendedor ve solo lo suyo.

### 4. Cómo se construyó y qué sigue (4 min)

- El catálogo existente se carga con un notebook a un Lakehouse; la app lo consulta por SQL sin copiarlo.
- Sin llaves: Entra ID en cada salto y control de acceso por rol.
- Resultados con listas sintéticas (`docs/resultados.md`): 44 de 44 renglones detectados, con cantidad y SKU correctos; las certezas altas fueron correctas en todos los casos.
- Siguientes pasos para llevarlo a producción: catálogo real, medición con listas reales, restringir la escritura a la Function y definir el flujo de aprobación.

## Preguntas frecuentes

| Pregunta | Respuesta corta |
|---|---|
| ¿Y si el modelo se equivoca? | Por eso hay certeza por renglón, observaciones y revisión humana obligatoria. Las cuentas (medidas, calibres, tolerancias) las hace código determinista. |
| ¿Puede leer letra difícil? | Sí, con visión. Los renglones dudosos se marcan "por revisar" y se explican. |
| ¿Qué pasa si no existe la medida exacta? | Propone el SKU más próximo y lo explica en las observaciones. |
| ¿Dónde viven los datos? | En el Lakehouse y la base de datos de la app, dentro del tenant. Los modelos y el Lakehouse se llaman con la identidad de la app, sin llaves; el vendedor solo necesita acceso a la app. |
| ¿Quién llama a Foundry? | La identidad de la app, no el vendedor. En la demo es la cuenta de quien desplegó; en producción debe ser un service principal con el rol mínimo (Cognitive Services OpenAI User). |
| ¿Se puede usar con otro catálogo? | Sí. El notebook acepta cualquier CSV con las columnas indicadas en el README. |
| ¿Cuánto cuesta? | Capacidad de Fabric mientras esté activa más el consumo de los modelos. Se pausa al terminar. |

## Si algo falla

- **La app no responde o muestra "No hay conexión con el servicio":** esperar unos segundos y recargar; si persiste, usar `docs/arquitectura.html` (se abre sin conexión) y las capturas del README para contar el flujo.
- **Una lista tarda más de 60 s:** la Function se corta a los 250 s; probar con una lista más corta o un solo archivo.
- **La capacidad está pausada:** reanudarla y esperar unos minutos.

## Al terminar

1. Pausar la capacidad: `pwsh infra/capacity.ps1 -Action Pause`.
2. Borrar de la carpeta de descargas cualquier lista real que se haya usado.
