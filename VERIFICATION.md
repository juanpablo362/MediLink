# Entregable 7 · Informe de pruebas técnicas de MediLink

Verificación del **7 de diciembre de 2026** (hora de Hermosillo) de la aplicación Flutter del paciente y la API ASP.NET Core. Se probaron activación, autenticación, resultados, descarga de archivos, permisos, recuperación ante fallos de comunicación y avisos con datos ficticios.

## Versiones y resultados por entorno

Los registros y las capturas de la ejecución local se entregan junto con el informe en `outputs/entregable-7/evidencias/`. Los enlaces de GitHub Actions permiten consultar las ejecuciones y los artefactos de CI desde el repositorio.

| Componente y modo | Entorno | Resultado | Evidencia |
| --- | --- | --- | --- |
| Flutter `debug` | Flutter 3.50.1, Dart 3.14.0, Windows. Pruebas unitarias y de widgets con respuestas HTTP controladas | **Aprobado.** 42 de 42. `flutter analyze` sin hallazgos | [Pruebas](outputs/entregable-7/evidencias/flutter-debug.log) · [Análisis](outputs/entregable-7/evidencias/flutter-analisis.log) |
| Flutter web `release` | Windows y Microsoft Edge a 430 × 850 px. Respuestas HTTPS controladas mediante Playwright | **Aprobado.** Compilación y cuatro comprobaciones en navegador. La validación Android se registra en P01 | [Compilación](outputs/entregable-7/evidencias/flutter-web-release.log) · [Ejecución en Edge](outputs/entregable-7/evidencias/flutter-web-release-navegador.log) |
| API `Debug` | .NET SDK 10.0.404, Windows, SQLite temporal. API real mediante `WebApplicationFactory` | **Aprobado.** 17 de 17 | [Consola](outputs/entregable-7/evidencias/api-debug.log) · [TRX](outputs/entregable-7/evidencias/api-debug.trx) |
| API `Release` local | Windows | **Fallido en el entorno local.** Control de aplicaciones bloqueó los ensamblados e impidió descubrir las pruebas | [Registro local](outputs/entregable-7/evidencias/api-release-intento-1.log) · [TRX local](outputs/entregable-7/evidencias/api-release-intento-1.trx) |
| API `Release` en CI | GitHub Actions, Linux. Trabajos `test (sqlite)` y `test (postgres)` | **Aprobado.** Ambos trabajos confirmaron compilación, suite HTTP y verificación de migraciones | [Ejecución y artefactos TRX de CI](https://github.com/juanpablo362/MediLink/actions/runs/47729645444) |
| Publicación de API | Azure App Service, flujo de `main` | **Aprobado** el paso de publicación. Validación funcional del servicio alojado en P03 | [Trabajo de despliegue](https://github.com/juanpablo362/MediLink/actions/runs/47729645437/job/146335979771) |

Se verificaron [MediLink_Movil `0bb7fd7`](https://github.com/juanpablo362/MediLink_Movil/commit/0bb7fd708cbc6cbb1c6565006d5934f65445fe67) y [MediLink API `7e81ede`](https://github.com/juanpablo362/MediLink/commit/7e81ede7ffff100b6464d19c17b66fca5f80ac5c). La evidencia de CI corresponde a [`main` `0e97ec8`](https://github.com/juanpablo362/MediLink/commit/0e97ec8634a039a1729b10a1ba1112e3f1de08e2), con el mismo contenido que la revisión local según la [comparación de GitHub](https://github.com/juanpablo362/MediLink/compare/7e81ede7ffff100b6464d19c17b66fca5f80ac5c...0e97ec8634a039a1729b10a1ba1112e3f1de08e2).

## Criterios de aceptación y resultados

Los identificadores de esta matriz permiten reproducir y citar los escenarios del informe. Algunas filas agrupan varias aserciones o pruebas. Los totales de la sección anterior corresponden a los ejecutores de pruebas.

| ID | Caso y datos | Resultado esperado | Resultado obtenido | Estado y evidencia |
| --- | --- | --- | --- | --- |
| CA-01 | El laboratorio invita a un paciente. Se intenta activar con un código vencido y luego con uno válido. Se reutiliza el código válido | La cuenta se crea una vez. Se rechaza un código vencido o consumido | `410` para el vencido, `204` para la primera activación y `410` al reutilizar el código | **Aprobado.** API `Patient_activation_is_single_use…` |
| CA-02 | Inicio de sesión con contraseña incorrecta y correcta. Cierre de sesión y petición con el JWT anterior | Rechazo de credenciales inválidas. Emisión de sesión válida y revocación al salir | `401` con contraseña incorrecta. Inicio autorizado con la correcta. Logout `204` y JWT anterior rechazado con `401` | **Aprobado.** API `Authentication_requires_real_password…`, `Patient_activation_is_single_use…` |
| CA-03 | Paciente consulta sus órdenes y prueba los archivos propios, ajenos y pendientes. Intenta acceder al listado de personal | Atiende solo sus órdenes. El PDF propio cerrado se entrega íntegro. Los archivos pendientes o ajenos quedan ocultos. El rol paciente carece de acceso al listado del personal | La cuenta solo recibió sus órdenes. Los adjuntos pendientes llegaron vacíos. Archivos pendientes y ajenos devolvieron `404`, listado de personal `403`. El PDF propio coincidió byte a byte | **Aprobado.** API `Patient_activation_is_single_use…` |
| CA-04 | Médico consulta una orden de otro médico. Personal de laboratorio consulta fuera de su sucursal. Se prueba un enlace con alcance de orden | Cada rol ve los recursos asignados. Un enlace acotado muestra únicamente la orden autorizada | La API ocultó la orden ajena y bloqueó accesos a catálogos o administración. El enlace se limitó a su orden y la API aplicó la restricción por sucursal | **Aprobado.** API `Doctor_can_only_read_own_orders…`, `Branch_permissions_and_patient_links…` |
| CA-05 | Abrir enlace vencido, revocado o afectado por reapertura de una orden. Revocar durante una descarga con el detalle abierto | La consulta vencida o revocada se detiene. La reapertura oculta resultados. El cliente limpia los datos y vuelve al acceso al recibir revocación | La API respondió `410` para los enlaces vencidos o revocados y ocultó los resultados reabiertos. Flutter cerró las rutas de detalle y descarga tras la respuesta de revocación | **Aprobado.** API `Patient_links_expire…` y Flutter `api_pantallas_test.dart` |
| CA-06 | Cerrar una orden sin adjunto, cargar un formato inválido, adjuntar PDF y DICOM válidos y descargar | Se bloquea un cierre incompleto. Se valida formato. Los originales conservan sus bytes y se permite lectura parcial de PDF | Cierre incompleto `409`, tipo inválido `400`, lectura parcial de PDF `206`, DICOM Part 10 recuperado sin transformación. Flutter validó firma y tamaño y mostró píxeles de un DICOM admitido | **Aprobado.** API `Order_lifecycle_stores_real_files…`, `Dicom_part10_is_validated…`; Flutter `resultados_api_test.dart` y `dicom_archivo_test.dart` |
| CA-07 | Interrumpir una consulta, hacer fallar el contacto y entregar una respuesta de una sesión anterior | Error recuperable. Se conservan resultados válidos tras un fallo de contacto y se descartan respuestas tardías de otra consulta | Los dobles HTTP produjeron un mensaje recuperable. La app conservó la consulta válida sin sustituirla por datos ficticios y descartó respuestas y descargas tardías | **Aprobado con fallos controlados.** Flutter `resultados_api_test.dart` y `api_pantallas_test.dart` |
| CA-08 | Intentar iniciar sesión repetidamente con clave incorrecta. Desactivar una cuenta con sesión vigente | Bloqueo después de cinco fallos y revocación inmediata al desactivar | Tras cinco fallos, la contraseña correcta también recibió `401`. Con el reloj de pruebas adelantado 16 minutos, el acceso volvió a dar `200`. El token de una cuenta desactivada recibió `401` | **Aprobado.** API `Disabled_accounts_lose_access…` |
| CA-09 | Registrar una instalación como paciente, repetir el registro, intentar como laboratorio y cerrar orden | Registro idempotente autorizado para paciente. Aviso para el dispositivo asociado. Cerrar sesión invalida el registro | Dos respuestas `204` para el mismo registro. Laboratorio `403`. El emisor de pruebas recibió el aviso para la instalación esperada. Tras logout el JWT devolvió `401` y el siguiente cierre dejó la cola sin un envío para esa cuenta | **Aprobado con emisor de pruebas.** API `Closing_order_notifies…`. La entrega de Firebase al dispositivo se registra en P02 |
| CA-10 | Crear órdenes simultáneas, enviar un cambio con versión desactualizada y eliminar una orden con archivos | Folios únicos. El cambio obsoleto no pisa un adjunto. Al eliminar se retiran sus recursos asociados | Se conservaron folios distintos, se rechazó la actualización obsoleta y quedaron eliminados los adjuntos y enlaces acotados de la orden borrada | **Aprobado.** API `Concurrent_order_creation…`, `Stale_order_update…`, `Deleting_order_removes…` |
| CA-11 | Navegación del paciente con ancho de 360 px y texto ampliado. Buscar un estudio mediante variantes de mayúsculas y acentos | Las cuatro pantallas se renderizan con texto ampliado. La búsqueda conserva los resultados esperados | Flutter completó la navegación y el filtro en las pruebas de widgets y del repositorio | **Aprobado en simulación.** Flutter `paciente_flujos_test.dart` y `estudios_repositorio_test.dart` |
| CA-12 | Abrir Flutter web `release` en Edge. Activar la cuenta, iniciar sesión, consultar el estudio y pulsar **Consultar PDF** | La interfaz completa el flujo. Envía los campos esperados, adjunta el token a los recursos protegidos y recibe los bytes del PDF de prueba | Acceso visible, activación `204`, inicio y consulta `200`, descarga `200` y bytes idénticos al PDF de prueba. El cliente envió el token a resultados y al archivo. La solicitud de contacto se envió sin token | **Aprobado con HTTP controlado.** [Registro B00–B03](outputs/entregable-7/evidencias/flutter-web-release-navegador.log) · [Acceso](outputs/entregable-7/evidencias/release-00-acceso.png) · [Confirmación de activación](outputs/entregable-7/evidencias/release-01-activacion.png) · [Estudios](outputs/entregable-7/evidencias/release-02-estudios.png) |

## Pruebas pendientes

| ID | Verificación | Aceptación pendiente | Dependencia |
| --- | --- | --- | --- |
| P01 | Instalar y ejecutar compilaciones Android debug y release. Repetir el acceso, descarga, exportación y corte de red en equipo real o emulador | En release, el cliente usa HTTPS y completa los flujos. Los permisos del sistema y la exportación responden correctamente | `adb devices -l` no mostró dispositivos conectados y el emulador no enumeró un AVD configurado para la prueba |
| P02 | Validar notificación contra Firebase Cloud Messaging y permisos Android | Al autorizar notificaciones se registra la instalación y llega un aviso genérico al paciente correcto. Al denegar el permiso o revocar la sesión, se respeta el estado correspondiente | Dispositivo Android con servicios de Google Play y entorno Firebase de pruebas. CA-09 cubre API y cola mediante un emisor controlado |
| P03 | Probar servicio alojado y proveedores configurados en un ambiente de pruebas | Salud y flujos del paciente responden por HTTPS. El archivo permanece privado y su acceso depende de la API. El despliegue conserva la persistencia entre reinicios | CI confirmó el despliegue en Azure y usó PostgreSQL temporal. La consulta de salud de Azure desde este equipo terminó sin respuesta HTTP por un error de resolución de nombre. Faltan una URL accesible y cuentas ficticias del ambiente de pruebas. [Consulta de salud](outputs/entregable-7/evidencias/azure-salud.log) |
| P04 | Repetir el flujo Flutter web contra una API accesible por HTTPS y verificar la presentación visual del PDF | Los requests y las respuestas se observan en ambos componentes. La primera página del informe se renderiza y se puede exportar | La instancia local de pruebas no respondió a `/health/ready` durante el intento con Edge. CA-12 validó el cliente compilado con respuestas controladas hasta la recepción del PDF |

## Incidencias y seguimiento

| ID | Observación e impacto | Corrección o seguimiento | Estado |
| --- | --- | --- | --- |
| INC-01 | El primer intento de Flutter falló al crear `.dart-tool` bajo `%APPDATA%` durante el hook de compilación. La suite no llegó a ejecutar casos | Se desactivó la telemetría para el proceso con `DASH__SUPPRESS_ANALYTICS=true` y se repitieron las pruebas y la compilación web. Pasaron las 42 pruebas y se generó `build/web` | **Cerrada.** [Primer intento](outputs/entregable-7/evidencias/flutter-debug-intento-1.log) · [Reprueba debug](outputs/entregable-7/evidencias/flutter-debug.log) · [Build release](outputs/entregable-7/evidencias/flutter-web-release.log) |
| INC-02 | Windows bloqueó la carga de los binarios `Release` de la API. VSTest registró cero casos ejecutados en ese intento | Los trabajos Linux ejecutaron y aprobaron la suite Release en SQLite y PostgreSQL. Para cerrar el bloqueo específico de Windows, repetir el comando con un SDK y binarios autorizados en el entorno de pruebas | **Mitigada en CI.** [Fallo local](outputs/entregable-7/evidencias/api-release-intento-1.log) · [Reprueba equivalente](https://github.com/juanpablo362/MediLink/actions/runs/47729645444) |
| INC-03 | EF Core advirtió que `PRAGMA foreign_keys = 0` de `PatientAccountAccess` se ejecuta fuera de la transacción en SQLite. Las migraciones terminaron en la corrida regular | Automatizar en una copia desechable una interrupción del paso y comprobar que hay una ruta de recuperación antes de cerrar la incidencia | **Abierta.** Advertencia `20410` en [registro de API Debug](outputs/entregable-7/evidencias/api-debug.log) |
| INC-04 | ASP.NET Core no pudo persistir el anillo de claves de Data Protection en el perfil del proceso de pruebas en Windows. La suite JWT completó sus aserciones | Verificar persistencia del anillo y continuidad de descifrado tras reiniciar en el entorno de despliegue que utilice Data Protection | **Abierta para el entorno.** Evento `48` en [registro de API Debug](outputs/entregable-7/evidencias/api-debug.log) |

## Reproducción

Desde `MediLink_Movil/medilinkmovil` con Flutter 3.50.1:

```powershell
$env:DASH__SUPPRESS_ANALYTICS = 'true'
flutter pub get
flutter analyze --no-pub
flutter test --no-pub --reporter expanded
flutter build web --release --no-pub --no-web-resources-cdn --no-wasm-dry-run --dart-define=API_BASE_URL=https://localhost:5443/api/v1
```

Desde `MediLink/back` con .NET SDK 10.0.404, para repetir la suite con SQLite:

```powershell
dotnet test MediLink.slnx -c Debug --logger 'trx;LogFileName=api-debug.trx'
dotnet test MediLink.slnx -c Release --logger 'trx;LogFileName=api-release.trx'
```

Para PostgreSQL, el flujo de CI inicia un servidor de pruebas temporal y configura `MEDILINK_TEST_POSTGRES`. Cada prueba usa un esquema aislado. [Configuración del flujo de CI](https://github.com/juanpablo362/MediLink/blob/0e97ec8634a039a1729b10a1ba1112e3f1de08e2/.github/workflows/api.yml).
