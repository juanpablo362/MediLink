# MediLink

Plataforma para laboratorios clínicos: pacientes, órdenes, resultados PDF/DICOM y consulta por médicos o enlaces de paciente. El portal de laboratorio se puede instalar como PWA y guarda órdenes localmente para sincronizarlas al recuperar conexión.

| Componente | Directorio | Tecnología |
|---|---|---|
| Frontend | [front](front/README.md) | Angular |
| API | [back](back/README.md) | ASP.NET Core 10, Entity Framework Core 10 |

La API incluye persistencia local SQLite y un proveedor PostgreSQL para Neon. El portal médico utiliza la API real para autenticación, órdenes, consulta de PDF y descarga de resultados PDF/DICOM. Los portales de laboratorio y paciente conservan los datos simulados hasta su integración.
