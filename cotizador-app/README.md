# cotizador-app

Fabric App (Rayfin) del cotizador: interfaz en React, tres Functions (`procesarLista`, `guardarCotizacion`, `buscarProductos`) y una base de datos propia con las cotizaciones.

```text
packages/frontend   Interfaz (React + Vite + Tailwind): carga de fotos, PDF o texto, revisión del renglón y guardado
packages/functions  Pipeline del agente y acciones de confianza (ver docs/decisiones.md del repositorio)
packages/data       Entidades Cotizacion y CotizacionLinea con seguridad por dueño
packages/shared     Contratos de los registros, seguros para el navegador
rayfin/             Configuración del servicio (rayfin.yml)
```

## Requisitos

- Node.js 24 (Rayfin soporta 20, 22 y 24), Azure Functions Core Tools 4 y haber ejecutado `npx rayfin login` con la cuenta del tenant de Fabric.
- `packages/functions/src/app-config.ts` generado con `pwsh ../infra/write-app-config.ps1` (no se versiona).
- El Lakehouse con el catálogo ya cargado y los modelos de Foundry desplegados (ver el README de la raíz).

## Comandos

```powershell
$env:RAYFIN_WORKSPACE_ID = '<id-del-workspace>'   # destino de la sesión de desarrollo
npm install
npm run dev -- --yes              # backend en Fabric + Functions locales (puerto 7071) + interfaz en http://localhost:5173
npm run typecheck && npm run lint
npm test                          # pruebas de la interfaz
npm run -w @rayfin-app/functions test   # pruebas del pipeline y del guardado
npm run validate:functions        # el contrato tipado coincide con las Functions registradas
npx rayfin up --workspace <nombre-del-workspace> --yes   # despliegue a Fabric
```

`rayfin up` agrega a `rayfin/rayfin.yml` la URL del sitio publicado. Ese cambio es del ambiente: no lo confirmes en git.

## Seguridad

- Cada usuario solo lee y escribe sus propias cotizaciones (`owner_id = claims.sub`, aplicado por el servidor).
- El alias del vendedor y el dueño del registro los fija la Function a partir del token validado del usuario, no del navegador.
- Las Functions usan la identidad de la app (sin llaves) para Foundry y para el SQL endpoint del Lakehouse.
