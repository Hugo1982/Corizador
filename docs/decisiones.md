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
