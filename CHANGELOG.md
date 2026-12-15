# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado semántico.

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
