# Plan de pruebas — MediLink (web)

**Proyecto:** MediLink  
**Alcance:** aplicación web / PWA (`front`) y API (`back`)  
**Fecha:** 26 de noviembre de 2026  
**Versión:** 1.0  

## 1. Objetivo

Definir **cómo se realizarán** las pruebas del sistema web MediLink y **qué herramientas se usarán**. Es un plan a futuro: enfoque, entornos, casos previstos y evidencias a generar. No incluye el cliente móvil Flutter.

## 2. Alcance previsto

| Incluido | Fuera de este plan |
|---|---|
| Angular PWA (`front`): autenticación, órdenes, cola offline, consulta de resultados | App Flutter (`MediLink_Movil`) |
| ASP.NET Core Web API (`back`): validaciones, JWT, órdenes, PDF | Notificaciones push (FCM) |
| PostgreSQL, IndexedDB (cola mínima) y Cloudflare R2 (PDF privados) | Facturación, interoperabilidad externa |
| Datos ficticios de demostración | Datos clínicos reales |

Flujos prioritarios a cubrir: registro de órdenes online/offline, sincronización idempotente, publicación y consulta autorizada de PDF.

## 3. Enfoque general

1. Unitarias de lógica Angular y de reglas/validaciones en la API.
2. Integración entre servicios Angular, API, base de datos y almacenamiento.
3. Sistemas / E2E del recorrido completo en navegador.
4. Rendimiento y estrés sobre UI y endpoints críticos.
5. Regresión reejecutando la suite tras cada cambio relevante.
6. Funcionales contra checklist de aceptación y usabilidad frente a mockups.

| Entorno | Uso previsto |
|---|---|
| Local (Node / .NET) | Unitarias e integración de componentes |
| API + PostgreSQL de desarrollo | Integración backend y contratos REST |
| Navegador (Chrome) | Sistemas, funcionales, usabilidad, rendimiento de UI |
| Herramientas de carga | Rendimiento y estrés de API |

## 4. Herramientas que se utilizarán

| Tipo de prueba | Herramienta principal | Apoyo | Cómo se ejecutará |
|---|---|---|---|
| Unitarias | **Vitest** (`ng test`) en Angular; **xUnit** en ASP.NET Core | Angular TestBed, mocks/fakes | `npm test` en `front/`; `dotnet test` en `back/` |
| Integración | **Vitest** + TestBed / HttpTesting; **WebApplicationFactory** (ASP.NET) | PostgreSQL de prueba, Postman/Newman para contratos | Suites de integración + colección Postman |
| Sistemas | **Playwright** | Chrome, entorno local front+API | Recorridos E2E automatizados |
| Rendimiento | **Chrome DevTools** (Performance/Lighthouse); **k6** en API | Build de producción Angular | Perfilado de UI y escenarios de carga HTTP |
| Regresión | Suites Vitest + xUnit + Playwright | `ng build`, análisis estático, CI local | Reejecución tras cada cambio relevante |
| Estrés | **k6** (o Artillery) | API en ambiente de prueba | Picos de creación de órdenes y consulta de resultados |
| Funcionales | **Playwright** + Vitest | Checklist de criterios de aceptación | Casos PF del recorrido de órdenes/PDF |
| Usabilidad | Revisión heurística manual | Mockups `front/docs/mockups/`, Lighthouse Accessibility | Sesión con guion frente a diseño |

Dependencias previstas en frontend: Vitest (ya en el proyecto), Playwright. En backend: xUnit y paquetes de prueba de ASP.NET Core. Para API de carga: k6. Para contratos: Postman.

## 5. Cómo se hará cada tipo de prueba

### 5.1 Pruebas unitarias

**Cómo:** tests aislados de servicios, pipes, validaciones de formularios y reglas de negocio de la API, sin depender de red real.

| ID | Qué se probará | Resultado esperado | Herramienta |
|---|---|---|---|
| PU-01 | Validación de campos obligatorios de una orden | Rechazo de datos incompletos | Vitest / xUnit |
| PU-02 | Generación y reutilización de `clientOperationId` | Un ID estable por operación nueva | Vitest |
| PU-03 | Reglas de autorización por recurso (servicio/dominio) | Permitir o denegar según rol/vínculo | xUnit |
| PU-04 | Estados de cola offline (`pendiente`, `sincronizando`, `sincronizada`, `error`) | Transiciones válidas solamente | Vitest |

### 5.2 Pruebas de integración

**Cómo:** conectar capas reales o dobles controlados (API + DB, Angular + HTTP mock/real, adaptador R2 de prueba).

| ID | Qué se probará | Resultado esperado | Herramienta |
|---|---|---|---|
| PI-01 | `POST /api/ordenes` con datos válidos | Persistencia en PostgreSQL y respuesta coherente | WebApplicationFactory / Postman |
| PI-02 | Reenvío con el mismo `clientOperationId` | Una sola orden; sin duplicados | xUnit integración / Postman |
| PI-03 | Publicación de PDF y metadatos | Objeto privado en R2 + referencia en DB | Integración API + R2 de prueba |
| PI-04 | Cola IndexedDB ↔ API al recuperar conectividad | Orden marcada sincronizada solo tras confirmación | Vitest + dobles / E2E parcial |

### 5.3 Pruebas de sistemas

**Cómo:** levantar front y API, ejecutar en navegador el flujo de punta a punta como usuario de laboratorio, médico o paciente.

| ID | Qué se probará | Resultado esperado | Herramienta |
|---|---|---|---|
| PS-01 | Registro online de orden | Confirmación en UI y registro en API/DB | Playwright |
| PS-02 | Captura offline y sincronización | Pendiente en IndexedDB → una sola orden al volver online | Playwright + DevTools Application |
| PS-03 | Publicar y consultar PDF autorizado | Acceso permitido al autorizado; denegado al no autorizado | Playwright |
| PS-04 | Acceso sin autenticación a recurso protegido | Rechazo sin exponer datos | Playwright / Postman |

### 5.4 Pruebas de rendimiento

**Cómo:** medir tiempos de carga y respuesta de UI con Lighthouse/DevTools; medir latencia y throughput de endpoints con k6.

| ID | Qué se medirá | Criterio orientativo | Herramienta |
|---|---|---|---|
| PR-01 | Carga inicial de la PWA (build producción) | Métricas Lighthouse aceptables en red controlada | Lighthouse |
| PR-02 | Tiempo de creación de orden (API) | Latencia p95 dentro del umbral acordado | k6 |
| PR-03 | Listado/consulta de órdenes en UI | Interacción fluida sin bloqueos largos | Chrome DevTools Performance |

### 5.5 Pruebas de regresión

**Cómo:** tras cada cambio relevante, volver a correr unitarias, integración crítica y E2E del recorrido principal.

| ID | Qué se hará | Resultado esperado | Herramienta |
|---|---|---|---|
| PG-01 | Reejecutar unitarias front y back | Suites en verde | Vitest, xUnit |
| PG-02 | Reejecutar E2E del flujo órdenes/PDF | Sin roturas del recorrido | Playwright |
| PG-03 | Verificar build de producción | `ng build` sin errores | Angular CLI |

Regla: al corregir un defecto, añadir o actualizar una prueba automatizada cuando sea factible.

### 5.6 Pruebas de estrés

**Cómo:** generar carga concurrente sobre creación/consulta de órdenes y, si aplica, reintentos de sincronización; observar errores, latencia y uso de recursos.

| ID | Qué se hará | Resultado esperado | Herramienta |
|---|---|---|---|
| PE-01 | Muchas creaciones concurrentes de órdenes | Sin corrupción; idempotencia respetada | k6 |
| PE-02 | Pico de consultas de resultado/PDF | Errores controlados; sin caída del servicio | k6 |
| PE-03 | Reintentos masivos con el mismo `clientOperationId` | Sin órdenes duplicadas | k6 / Postman runner |

### 5.7 Pruebas funcionales

**Cómo:** checklist de funciones del producto web, automatizada con Playwright y apoyada en Vitest donde la lógica sea local.

| ID | Función a verificar | Condición de éxito | Herramienta |
|---|---|---|---|
| PF-01 | Autenticación | Solo usuarios válidos acceden a rutas protegidas | Playwright |
| PF-02 | Crear orden online | Orden creada y visible/confirmada | Playwright |
| PF-03 | Guardar orden sin conexión | Queda pendiente en IndexedDB | Playwright |
| PF-04 | Sincronizar pendientes | Una sola persistencia en servidor | Playwright |
| PF-05 | Adjuntar resultado PDF | Metadatos y archivo privado correctos | Playwright |
| PF-06 | Consultar PDF según permiso | Autorizado ve; no autorizado recibe denegación | Playwright |

### 5.8 Pruebas de usabilidad

**Cómo:** sesión con guion, comparación con mockups y revisión de accesibilidad básica.

| ID | Qué se evaluará | Criterio | Herramienta |
|---|---|---|---|
| PUZ-01 | Flujos de laboratorio / paciente vs mockups | Jerarquía y textos coherentes con el diseño | Revisión manual + capturas |
| PUZ-02 | Claridad de errores y estados (pendiente, error, denegado) | El usuario entiende qué ocurrió y qué hacer | Checklist heurística |
| PUZ-03 | Accesibilidad básica (contraste, teclado, labels) | Sin bloqueos graves de uso | Lighthouse Accessibility |
| PUZ-04 | Uso offline percibido | El estado pendiente es claro; no parece un fallo opaco | Usuario de prueba |

**Guion previsto (15–20 min):** iniciar sesión → crear orden → simular sin red → recuperar conexión y sincronizar → publicar PDF → consultar con usuario autorizado y con uno no autorizado → anotar confusiones.

## 6. Cobertura prevista por componente

| Componente | Casos que lo cubrirán |
|---|---|
| Angular (UI, formularios, cola IndexedDB) | PU-02, PU-04, PI-04, PS-01…PS-02, PF-01…PF-04, PUZ-* |
| ASP.NET Core Web API | PU-01, PU-03, PI-01…PI-03, PS-03…PS-04, PF-05…PF-06 |
| PostgreSQL | PI-01, PI-02, PE-01, PE-03 |
| Cloudflare R2 | PI-03, PS-03, PF-05 |
| Recorrido E2E completo | PS-*, PF-*, PG-02 |

## 7. Comandos previstos

```powershell
# Frontend
cd front
npm test
npx playwright test
ng build

# Backend
cd back
dotnet test

# Carga / estrés (ejemplo)
k6 run scripts/carga-ordenes.js
```

Postman se usará para colecciones de contrato REST (creación idempotente, autorización y PDF).

## 8. Roles y evidencias a generar

| Rol | Qué hará |
|---|---|
| Frontend | Vitest, Playwright UI, usabilidad frente a mockups |
| Backend | xUnit, integración API/DB/R2, escenarios k6/Postman |
| Equipo | Recorridos de sistema, registro de defectos y evidencias |

Evidencias previstas: salida de consolas de test, reportes Playwright, capturas del recorrido, resultados Lighthouse/DevTools, reportes k6 y defectos trazados a los IDs de este plan.

## 9. Riesgos previstos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Backend aún en construcción | Retraso de integración/E2E | Empezar unitarias front y contratos mock; integrar cuando la API esté lista |
| Ambiente R2/DB no disponible | Bloqueo de PDF y persistencia | Usar adaptadores/dobles solo en local; no presentarlos como integración real |
| Offline difícil de automatizar | Huecos en PS-02/PF-03 | Playwright + control de red / DevTools; guion manual de respaldo |
| Umbrales de rendimiento indefinidos | Resultados poco accionables | Acordar p95 y criterios Lighthouse antes de cerrar PR/PE |

## 10. Referencias

- Arquitectura y alcance: `MediLink_Movil/docs/PROJECT_CONTEXT.md` (contexto de sistema; este plan aplica solo a la parte web)
- Incremento y criterios: `MediLink_Movil/docs/CURRENT_TASK.md`, `IMPLEMENTATION_PLAN.md`
- Mockups web: `front/docs/mockups/`
- [Angular testing](https://angular.dev/guide/testing) · [Vitest](https://vitest.dev/) · [Playwright](https://playwright.dev/) · [k6](https://k6.io/) · [Postman](https://www.postman.com/)
