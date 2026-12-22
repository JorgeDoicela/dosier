# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

## [0.3.1] - 2026-12-22

### Corregido
- Resolución automática de `/apiDosier/api` en `axios_config.ts` cuando el portal se despliega bajo `/appDosier` en IIS (#8).

## [0.3.0] - 2026-12-22

### Agregado
- Arquitectura de portafolio multi-documento y expediente consolidado por asignatura (PEA, Plan Analítico y documentos curriculares asociados).
- Planificación documental y académica en cascada en el módulo de Calendario con soporte multi-documento.
- Formato 2026 para Plan Analítico con exportación PDF horizontal, agrupación por semestre y filtros por rol.
- Consulta histórica por períodos académicos (límite canónico de 3 períodos) y verificación docente pública.
- Desacoplamiento de colaboración docente multi-documento y revisión curricular por expedientes.
- Script DDL consolidado de producción compatible con MySQL 5.7 (`scripts/base_datos/`).

### Cambiado
- Unificación de contenedores visuales (`PageContainer` y `SurfaceCard`) y simplificación de calendario, dashboards y firma digital.
- Sincronización de docentes activos desde `profesores` y refuerzo RBAC multi-documento.

### Eliminado
- Tablas obsoletas `doc_*` sin uso y módulo heredado de notas rápidas.

## [0.2.0] - 2026-12-15

### Agregado
- Aislamiento multi-sistema (`id_sistema` con FK a `rbac_sistema`) en las 18 tablas transversales `doc_*`, resolución dinámica al iniciar, interceptor de alcance en EF Core y pruebas de aislamiento (`#3`).
- Perfil de firma digital compartida en `doc_user_signature_profiles` con soporte `MEDIUMTEXT` (`#3`).
- Revisión de autoridades por período académico para Vicerrectorado (`GestionCarreraService` y `AutoridadesPeriodoTab`).

### Cambiado
- Consolidación de las 7 tablas hijas de contenido del PEA en `doc_pea.contenidoEstructuradoJson` mediante el agregado tipado `PeaContenidoEstructurado`, preservando `doc_pea_observaciones`, `doc_pea_trazabilidad` y el contrato REST/DTO (`#4`).
- Resolución dinámica de `id_sistema` desde `rbac_sistema` en los seeders de `doc_document_templates` en `03_curriculum_pea_oficial.sql` (`#4`).

## [0.1.0] - 2026-12-11

- Primera versión en GitLab con la plantilla institucional ISTPET.
