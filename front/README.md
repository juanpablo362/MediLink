# MediLink · Frontend

MediLink es una plataforma web para laboratorios clínicos y centros de diagnóstico. Centraliza pacientes, órdenes de estudio y resultados en PDF o DICOM, y permite compartirlos con médicos y pacientes mediante enlaces seguros.

El portal médico está conectado al [backend .NET 10](../back/README.md): valida contraseñas, consulta sus órdenes y descarga los archivos originales. El acceso al laboratorio también valida credenciales en el servidor. Algunas pantallas conservan datos de demostración en memoria.

## Portales

| Portal | Ruta | Para quién |
|---|---|---|
| Laboratorio | `/lab` | Personal del laboratorio: registra órdenes, sube resultados y los comparte |
| Médico | `/medico` | Médicos que consultan los estudios de sus pacientes |
| Paciente | `/r/:token` | Pacientes que abren el enlace que les envió el laboratorio, sin crear cuenta |

### Laboratorio

- **Panel:** órdenes en proceso, atrasadas, por entregar hoy y listas en la semana, más la actividad reciente.
- **Órdenes:** lista filtrable por estado, asistente de nueva orden en cuatro pasos (paciente, médico, estudios y entrega) y detalle de cada orden. En el detalle se suben los resultados, se marca la orden como lista, se reabre o se comparte.
- **Catálogos:** pacientes, médicos y estudios.
- **Administración** (solo administradores): usuarios, sucursales y datos de la institución.

### Uso como PWA y captura sin conexión

- La app se puede instalar desde un navegador compatible cuando se sirve por HTTPS (localhost también funciona para desarrollo).
- El service worker guarda la interfaz para abrirla sin red. Los catálogos de pacientes, médicos y estudios se guardan en IndexedDB al cargarlos en línea y quedan separados por cuenta y sucursal.
- Si no hay conexión, una orden se guarda localmente y aparece como **Pendiente de sincronización** en el panel y en el indicador superior. La pantalla **Órdenes** sigue accesible y muestra las órdenes ya confirmadas por el servidor, también desde los datos disponibles en el dispositivo. Las órdenes pendientes no se mezclan con esa lista; aparecen ahí después de sincronizarse y recibir su folio. Al recuperar la conexión con el portal abierto, o al volver a abrirlo e iniciar sesión con la misma cuenta, la orden pendiente se envía a la API y cambia a **En proceso** cuando el servidor confirma el alta y asigna el folio.
- Se necesita iniciar sesión antes de desconectarse y cargar los catálogos al menos una vez. La sincronización ocurre con la app abierta o al abrirla; el navegador no garantiza ejecución en segundo plano.
- Las órdenes y catálogos offline permanecen en el almacenamiento de ese navegador, incluso al cerrar sesión. Usa equipos controlados por el laboratorio y borra sus datos locales desde la configuración del navegador al retirar un dispositivo.
- `npm start` no activa el service worker. Para preparar una versión PWA, ejecuta `npm run build` y sirve `dist/medilink-web/browser` desde HTTPS o localhost.

### Médico

Lista paginada de las órdenes que solicitó, con búsqueda por paciente, folio o estudio y filtros por fechas y estado. Los datos se consultan en el servidor. Permite ver PDF en el navegador mediante PDF.js, navegar sus páginas y descargar todos los adjuntos PDF/DICOM de cada estudio. Los DICOM se entregan como archivos originales para abrirlos en un visor externo; el portal médico no utiliza las imágenes simuladas del visor de demostración.

### Paciente

Página pública con los resultados de una persona. Si el enlace venció o no existe, muestra cómo contactar al laboratorio.

## Reglas de negocio

- Una orden está **En proceso** o **Lista**.
- Para marcarla como lista, cada estudio necesita al menos un archivo. Se puede reabrir.
- Los resultados solo se descargan o se ven en el visor cuando la orden está lista.
- Formas de entrega: impreso, correo y WhatsApp.
- El enlace del paciente vence a los 7 días (se configura en Administración → Configuración).
- Se aceptan archivos PDF y DICOM de hasta 500 MB.
- Un médico solo ve las órdenes donde él es el solicitante.

## Stack

- [Angular 22](https://angular.dev/) sin zone.js, con componentes standalone, señales y rutas perezosas.
- [PrimeNG 22](https://primeng.org/) con un tema propio basado en Aura.
- [Tailwind CSS 4](https://tailwindcss.com/) con tokens de diseño propios.
- [Vitest](https://vitest.dev/) para las pruebas unitarias.
- Fuentes Figtree y JetBrains Mono, instaladas con Fontsource.

## Requisitos

- Node.js 22.22.3 o posterior (también sirven 24.15 o posterior y 26 o posterior).
- npm 11.

## Puesta en marcha

```bash
npm install
npm start
```

Abre `http://localhost:4200/`. La aplicación se recarga sola al guardar cambios.

En Windows también puedes ejecutar `./front/start-local.ps1` desde la raíz del repositorio. Selecciona un Node compatible entre los que ya están disponibles en `PATH`, sin modificar la instalación global. Usa `-Check` para comprobar la versión seleccionada o `-Port 4201` para otro puerto. CI utiliza Node 24.

Para el portal médico, ejecuta también la API en otra terminal, siguiendo la configuración de [back/README.md](../back/README.md):

```powershell
dotnet run --project back/src/MediLink.Api
```

El comando anterior se ejecuta desde la raíz del repositorio y utiliza `http://localhost:5080`. `npm start` utiliza `proxy.conf.json` para redirigir `/api/**` al backend. Abre `http://localhost:4200/acceso?perfil=medico` y entra con una cuenta médica creada en la API y su contraseña real. Las cuentas simuladas `emarquez` y `rsaldana` no habilitan este portal.

El token de acceso médico se conserva en `sessionStorage`, vence según el servidor y se elimina al salir o ante un 401 autenticado. Cerrar sesión también solicita la revocación en la API. Una respuesta 403 muestra un problema de permisos y conserva la sesión. Si la API no está disponible, la pantalla ofrece reintentar; no sustituye las órdenes por datos simulados.

La compilación de producción toma la URL de la API de `src/environments/environment.ts`. La configuración de desarrollo usa la ruta relativa `/api/v1` con el proxy local.

### Licencia de PrimeNG

PrimeNG 22 requiere una licencia de PrimeUI. Sin ella, la aplicación funciona pero muestra el aviso "Invalid PrimeUI License". Hay una licencia Community gratuita para estudiantes y proyectos sin fines de lucro. Pon la clave en `src/environments/environment.shared.ts`:

```ts
export const sharedEnvironment = {
  primeNgLicense: 'TU-CLAVE',
  mockLatencyMs: 350,
};
```

## Cuentas de prueba

Usa una cuenta creada en la API y elige el perfil correspondiente en la pantalla de acceso. Para consultar resultados mediante un enlace, usa el que te haya enviado el laboratorio.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm start` | Servidor de desarrollo en el puerto 4200 |
| `npm run build` | Compilación de producción en `dist/medilink-web` |
| `npm run watch` | Compilación de desarrollo que se repite al guardar |
| `npm test` | Pruebas unitarias con Vitest |

## Estructura

```text
src/
├── app/
│   ├── core/          # Modelos, API simulada, sesión, guards, tema, utilidades
│   │   ├── api/       # MockApiService y la vista combinada de órdenes
│   │   ├── auth/      # Sesión por rol y guards de ruta
│   │   ├── data/      # Datos ficticios iniciales
│   │   ├── i18n/      # Traducción de PrimeNG al español
│   │   ├── models/    # Tipos del dominio
│   │   ├── theme/     # Preset de PrimeNG
│   │   └── util/      # Formatos es-MX, búsqueda sin acentos, descargas
│   ├── features/
│   │   ├── auth/      # Acceso y sesión cerrada
│   │   ├── lab/       # Panel, órdenes, catálogos y administración
│   │   ├── medico/    # Portal del médico
│   │   ├── paciente/  # Página pública de resultados
│   │   └── visor/     # Visor DICOM simulado
│   ├── layout/        # Estructura del portal del laboratorio y del médico
│   └── shared/ui/     # Componentes reutilizables
├── environments/      # Configuración (licencia de PrimeNG, latencia simulada)
└── styles/            # Tokens de diseño
```

## Accesibilidad

La interfaz sigue WCAG 2.2 AA:

- Contraste suficiente y foco siempre visible.
- Los estados llevan icono y texto, no solo color.
- Todos los campos tienen etiqueta y los errores se anuncian a lectores de pantalla.
- Hay un botón para saltar al contenido.
- Todo se puede usar con teclado.
- Se respeta la preferencia de reducir movimiento.

Todas las pantallas están pensadas primero para celular.

## Convenciones para colaborar

Antes de dar un cambio por terminado:

1. `npm run build` sin errores.
2. `npm test` en verde.
3. Revisa la pantalla a 360 px y a 1280 px, y navégala con teclado.

## Pendiente

- Conectar los portales de laboratorio y paciente al backend de `../back`.
- Módulo PWA para registrar órdenes sin conexión y sincronizarlas después.
- Visor DICOM clínico real. En el portal médico se descargan los archivos originales; los otros portales mantienen el visor de demostración.
