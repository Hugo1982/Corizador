// Copia este archivo a app-config.ts (ignorado por git) o genéralo con: pwsh infra/write-app-config.ps1
// Los valores reales del ambiente nunca se versionan.
export const APP_CONFIG = {
  foundryEndpoint: 'https://<recurso>.cognitiveservices.azure.com',
  foundryApiVersion: '2025-04-01-preview',
  deploymentExtraccion: 'extraccion',
  deploymentSeleccion: 'seleccion',
  sqlServer: '<endpoint>.datawarehouse.fabric.microsoft.com',
  sqlDatabase: '<nombre-del-lakehouse>',
} as const;
