# 05. Arquitectura de Portafolio Docente Multi-Documento

Este documento especifica la arquitectura técnica, el modelo de datos híbrido, los motores transversales de backend y la interfaz de usuario que permiten a **DOSIER** escalar desde la gestión exclusiva del Programa de Estudio de la Asignatura (PEA) hacia un **Portafolio Docente e Institucional Multi-Documento** (PEA, Plan Analítico / Sílabo, Guías APE, Guías de Estudio, Seguimiento de Tutorías, Informes de Acompañamiento de Carrera y Actas) sin duplicar tablas SQL, controladores ni pantallas por cada formato institucional.

---

## 1. Justificación Ingenieril: Modelo Híbrido vs. Explosión Relacional

El diseño inicial de extensión (`scripts/base_datos/extensiones/99_extension_futura_curriculum_silabo_guias.sql`, actualmente eliminado) proponía un enfoque relacional puro por tipo de documento que requería **18 tablas físicas nuevas y 18 triggers** únicamente para soportar Sílabo, Guías APE y Guías de Estudio, replicando además columnas fijas de estado y firma por cada documento y manteniendo llaves foráneas rotas hacia tablas ya consolidadas en JSON (`doc_pea_unidades`, `doc_pea_resultados_aprendizaje`).

Frente a esa limitación estructural, DOSIER adopta un **modelo híbrido centrado en el Motor Documental (`doc_documentos_instancias` + `doc_document_templates`)**:

1. **Núcleo Documental Unificado (SSOT):** Toda instancia de cualquier documento del portafolio reside en `doc_documentos_instancias`, gobernada por políticas declarativas en `doc_document_templates`.
2. **Tablas Transversales Fijas (5 tablas una sola vez):** Versionado inmutable de plantillas, observaciones, trazabilidad forense, relaciones padre-hijo de herencia y colaboradores CoWork se modelan una única vez de forma agnóstica por `instance_uuid`.
3. **Analíticas SQL Indexadas:** Los metadatos de contexto académico (`id_expediente`, `scope_type`, `id_periodo`, `id_carrera`, `id_asignatura`, `id_asignacion`, `id_docente_propietario`, `workflow_state`, `approved_at`) se promueven a columnas reales indexadas en `doc_documentos_instancias`, permitiendo reportes CACES mediante `GROUP BY` directo sin parsear `LONGTEXT` JSON.
4. **Regla de Cero Tablas por Formato Nuevo:** Incorporar un nuevo documento institucional requiere registrar su plantilla y configuración JSON (`scope_type`, `cardinality`, `workflow_config_json`, `signature_policy_json`, `inheritance_config_json`), sin crear nuevas tablas físicas ni controladores.

---

## 2. Modelo de Datos Híbrido y Esquema Relacional

Definido en `scripts/base_datos/01_sistema_base.sql` y mapeado en `backend/dosier_infrastructure/data/models/Dosier/Configurations/DocDocumentEngineConfigurations.cs`.

```mermaid
erDiagram
    doc_document_templates ||--o{ doc_document_template_versions : "versiona"
    doc_document_templates ||--o{ doc_documentos_instancias : "instancia"
    doc_expedientes_curriculares ||--o{ doc_documentos_instancias : "agrupa"
    doc_documentos_instancias ||--o{ doc_documento_observaciones : "observa"
    doc_documentos_instancias ||--o{ doc_documento_trazabilidad : "audita"
    doc_documentos_instancias ||--o{ doc_documento_colaboradores : "comparte"
    doc_documentos_instancias ||--o{ doc_documento_relaciones : "hereda"
    doc_documentos_instancias ||--o{ doc_documentos_firmas : "firma"
```

### 2.1. Extensiones Declarativas en `doc_document_templates`

| Columna | Tipo SQL | Default | Propósito |
| :--- | :--- | :--- | :--- |
| `scope_type` | `VARCHAR(30)` | `'ASIGNATURA'` | Ámbito documental: `ASIGNATURA`, `DOCENTE`, `CARRERA` o `INSTITUCIONAL`. |
| `cardinality` | `VARCHAR(20)` | `'SINGLE'` | Cardinalidad por ámbito: `SINGLE` (1:1) o `MULTIPLE` (1:N secuencial). |
| `workflow_config_json` | `LONGTEXT` | `NULL` | Definición JSON de etapas (`order`, `state`, `role`, `label`, `canObserve`, `finalizes`). |
| `signature_policy_json` | `LONGTEXT` | `NULL` | Política JSON de firmantes (`layout`, `slots[]` con `order`, `key`, `role`, `label`, `required`). |
| `inheritance_config_json` | `LONGTEXT` | `NULL` | Mapeo JSON desde plantilla padre (`sourceTemplateCode` y `fieldMappings`). |
| `regulatory_code` | `VARCHAR(100)` | `NULL` | Código normativo oficial CACES/ISTPET (mapeado en `DocumentTemplate.RegulatoryCode`). |

### 2.2. Columnas de Portafolio e Índices en `doc_documentos_instancias`

| Columna | Tipo SQL | Propósito |
| :--- | :--- | :--- |
| `id_expediente` | `INT(11) NULL` | Vínculo lógico con `doc_expedientes_curriculares` para documentos de asignatura. |
| `scope_type` | `VARCHAR(30)` | Ámbito efectivo de la instancia (`ASIGNATURA`, `DOCENTE`, `CARRERA`, `INSTITUCIONAL`). |
| `id_periodo` | `VARCHAR(20) NULL` | Período académico SIGAFI indexado. |
| `id_carrera` | `INT(11) NULL` | Carrera SIGAFI indexada para filtros y cumplimiento CACES. |
| `id_asignatura` | `INT(11) NULL` | Asignatura SIGAFI indexada (`NULL` en ámbitos `DOCENTE`/`CARRERA`). |
| `id_asignacion` | `INT(11) NULL` | Asignación docente SIGAFI indexada. |
| `id_docente_propietario` | `VARCHAR(50) NULL` | `IdSigafi` del docente o autoridad propietaria de la instancia. |
| `sequence_number` | `INT NOT NULL` | Número secuencial (`1` en `SINGLE`; `1..N` en `MULTIPLE`, ej. Guía APE #1, #2). |
| `workflow_state` | `VARCHAR(40)` | Estado granular del workflow (`Borrador`, `EnRevision`, `Observado`, `Corregido`, `RevisadoCoord`, `RevisadoAcad`, `Aprobado`). |
| `content_version` | `INT NOT NULL` | Versión de contenido de la instancia para detección de desactualización en documentos derivados. |
| `approved_at` | `DATETIME NULL` | Marca temporal exacta de aprobación definitiva. |
| `metrics_json` | `LONGTEXT NULL` | Resumen numérico estandarizado emitido por `IDocumentValidator` para analíticas. |

**Índices compuestos de rendimiento:**
* `idx_doc_inst_portafolio (id_sistema, id_periodo, id_carrera, template_code, workflow_state)`
* `idx_doc_inst_expediente (id_expediente, template_code, sequence_number)`
* `idx_doc_inst_docente (id_sistema, id_periodo, id_docente_propietario, template_code)`

### 2.3. Las 5 Tablas Transversales Agnósticas

| Tabla SQL | Entidad C# (`dosier_domain`) | Responsabilidad |
| :--- | :--- | :--- |
| `doc_document_template_versions` | `DocDocumentTemplateVersion` | Snapshot inmutable de `html_content`, `custom_css`, `collaborative_fields_json`, `theme_config_json`, `workflow_config_json` y `signature_policy_json` por `(id_sistema, template_code, version)`. |
| `doc_documento_observaciones` | `DocDocumentoObservacion` | Observaciones disciplinarias/normativas por `instance_uuid` y `seccion`, con estado (`Pendiente`, `Subsanada`, `Aprobada`) y respuesta docente. |
| `doc_documento_trazabilidad` | `DocDocumentoTrazabilidad` | Registro inmutable de transiciones de estado por `instance_uuid` con etapa, motivo, usuario, rol y hash `SHA-256`. |
| `doc_documento_relaciones` | `DocDocumentoRelacion` | Vínculos `DERIVED_FROM`, `ANNEX_OF`, `SUPERSEDES` entre `source_instance_uuid` y `target_instance_uuid`, registrando `source_content_version` sincronizada. |
| `doc_documento_colaboradores` | `DocDocumentoColaborador` | Control de co-redacción colegiada (`COAUTOR`, `REVISOR_INTERNO`) y estado de invitación (`Pendiente`, `Aceptado`, `Rechazado`, `Revocado`) por `instance_uuid`. |

### 2.4. Políticas Sembradas en Plantillas Oficiales (`03_curriculum_pea_oficial.sql`)

| Código de Plantilla | `scope_type` | `cardinality` | Circuito de Workflow y Firmas | Herencia (`sourceTemplateCode`) |
| :--- | :--- | :--- | :--- | :--- |
| `PEA_OFICIAL` | `ASIGNATURA` | `SINGLE` | 4 etapas/firmas (`Docente -> Coord. Carrera -> Coord. Académica -> Vicerrector`) | Ninguna (documento raíz) |
| `PLAN_ANALITICO` | `ASIGNATURA` | `SINGLE` | 3 etapas/firmas (`Docente -> Coord. Carrera -> Coord. Académica`) | `PEA_OFICIAL` (`objetivo_general`, `resultados_aprendizaje`, `contenidos_unidades`, `bibliografia_basica`) |
| `SEGUIMIENTO_TUTORIAS` | `DOCENTE` | `SINGLE` | 2 etapas/firmas (`Docente -> Coord. Carrera`) | Ninguna |
| `INFORME_ACOMPANAMIENTO_CARRERA` | `CARRERA` | `SINGLE` | 2 etapas/firmas (`Coord. Carrera -> Coord. Académica`) | Ninguna |

---

## 3. Arquitectura Backend Desacoplada (.NET 8)

```mermaid
flowchart LR
    API["DocumentInstancesController\n(.Workflow.cs / .Portfolio.cs)"]
    WF["DocumentWorkflowService\n(Workflow declarativo)"]
    VAL["IDocumentValidator\n(PeaCacesValidator)"]
    PORT["DocumentPortfolioService\n(Cardinalidad + Herencia + Analiticas)"]
    PROV["ExpedienteDocumentDataProvider\n(Contexto SIGAFI)"]
    ACC["DocumentAccessPolicy\n(Auth agnostica)"]
    HUB["CollaborationHub\n(SignalR + Yjs)"]
    SIGN["DosierInternalSigner / P12\n(Firmas multi-etapa)"]

    API --> WF
    API --> PORT
    WF --> VAL
    WF --> ACC
    HUB --> ACC
    SIGN --> WF
    PORT --> PROV
```

### 3.1. Contratos y Servicios Implementados

1. **`IDocumentAccessPolicy` / `DocumentAccessPolicy`** (`dosier_infrastructure/Common/Documents/DocumentAccessPolicy.cs`):
   * Resuelve el rol efectivo sobre cualquier `instance_uuid`: `Propietario`, `Colaborador`, `Revisor` o `SinAcceso`.
   * Evalúa titularidad (`id_docente_propietario` / `created_by`), colaboración aceptada en `doc_documento_colaboradores`, fallback retrocompatible a `doc_pea`, autoridades superiores (`dosier_admin`, `dosier_vicerrector`, `dosier_coord_acad`) y coordinadores de carrera validados contra `doc_autoridades_curriculares`.
   * Integrado en `CollaborationHub.JoinDocument` para blindar el acceso CoWork Yjs de todos los documentos.
2. **`IDocumentValidator` / `PeaCacesValidator`** (`dosier_infrastructure/Common/Documents/Validators/PeaCacesValidator.cs`):
   * Patrón Strategy por `TemplateCode`. `PeaCacesValidator` verifica la ecuación horaria RRA Art. 21 (`HorasContactoDocente + HorasPracticoExperimental + HorasAutonomo == TotalHorasAsignatura`) desde `data_snapshot_json` (con fallback a `doc_pea`) y persiste `metrics_json` (`horas_cd`, `horas_ape`, `horas_ta`, `total_horas`, `unidades_count`, `practicas_count`).
3. **`IDocumentWorkflowService` / `DocumentWorkflowService`** (`dosier_infrastructure/Common/Documents/DocumentWorkflowService.cs`):
   * Calcula capacidades efectivas (`DocumentCapabilitiesDto`: `puede_editar`, `puede_enviar_revision`, `puede_observar`, `puede_firmar`, `rol_firma_actual`, `etapa_actual`, `total_etapas`) para que el frontend no duplique reglas RBAC.
   * Ejecuta transiciones de estado (`Borrador`, `EnRevision`, `Observado`, `Corregido`, `RevisadoCoord`, `RevisadoAcad`, `Aprobado`) respetando `workflow_config_json`, invocando `IDocumentValidator` y registrando trazabilidad SHA-256 en `doc_documento_trazabilidad`.
   * Expone `HasCompletedAllRequiredSignaturesAsync(instanceUuid)`, consumido por `DosierInternalSignerSubservice` y `P12SignatureSubservice` para evitar sellar `DocumentState.Signed` en firmas intermedias hasta completar todos los slots obligatorios de `signature_policy_json`.
4. **`IDocumentPortfolioService` / `DocumentPortfolioService`** (`dosier_infrastructure/Common/Documents/DocumentPortfolioService.cs`):
   * Controla cardinalidad `SINGLE` vs `MULTIPLE` (numeración secuencial automática `sequence_number`).
   * Aplica herencia declarativa desde `inheritance_config_json` al crear instancias derivadas y registra la relación en `doc_documento_relaciones`.
   * Detecta desactualización del padre (`has_parent_update = parent.ContentVersion > rel.SourceContentVersion`) y permite re-sincronización controlada (`SyncFromParentAsync`).
   * Provee `GetPortfolioTrayAsync` (bandeja unificada filtrable por plantilla, período, carrera y estado) y `GetPortfolioAnalyticsAsync` (agregación SQL CACES por plantilla y estado).
5. **`ExpedienteDocumentDataProvider`** (`dosier_infrastructure/Common/Documents/Providers/ExpedienteDocumentDataProvider.cs`):
   * Implementa `IDocumentDataProvider` para entidades `Expediente`, `ASIGNATURA`, `DOCENTE`, `CARRERA` y plantillas derivadas, hidratando metadatos SIGAFI de solo lectura (`.AsNoTracking()`).
6. **Versionado Automático de Plantillas (`DocumentTemplateAdminService.PublishTemplateAsync`):**
   * En cada publicación de plantilla se persiste automáticamente un snapshot inmutable en `doc_document_template_versions` vía `DocumentTemplate.CreateVersionSnapshot()`.

---

## 4. Especificación de Endpoints REST Multi-Documento

Todos expuestos bajo `/api/documents/instances` en `DocumentInstancesController.Workflow.cs` y `DocumentInstancesController.Portfolio.cs` con serialización global `snake_case`:

| Método | Ruta | Autorización | Descripción |
| :--- | :--- | :--- | :--- |
| `GET` | `/{uuid}/capabilities` | Autenticado | Capacidades efectivas, etapa actual y firmas requeridas para el usuario autenticado. |
| `PATCH` | `/{uuid}/workflow` | Autenticado | Transición de estado declarativa validando roles y `IDocumentValidator`. |
| `GET` | `/{uuid}/observaciones` | Autenticado | Lista observaciones disciplinarias/normativas de la instancia. |
| `POST` | `/{uuid}/observaciones` | Autoridades / Admin | Registra observación por sección sobre la instancia. |
| `PATCH` | `/{uuid}/observaciones/{obsUuid}/subsanar` | Autenticado | Registra respuesta docente de subsanación. |
| `GET` | `/{uuid}/trazabilidad` | Autenticado | Historial forense inmutable de transiciones con hash SHA-256. |
| `GET` | `/{uuid}/colaboradores` | Autenticado | Lista colaboradores invitados/aceptados. |
| `POST` | `/{uuid}/colaboradores` | Autenticado | Invita a un docente colaborador (`COAUTOR` / `REVISOR_INTERNO`). |
| `PATCH` | `/{uuid}/colaboradores/responder` | Autenticado | Acepta o rechaza una invitación de colaboración. |
| `GET` | `/portfolio/templates` | Autenticado | Catálogo de plantillas activas filtrable por `scopeType`. |
| `GET` | `/portfolio/expediente/{idExpediente}` | Autenticado | Portafolio completo de asignatura (instrumentos 1:1 y 1:N + estado de herencia). |
| `GET` | `/portfolio/scope` | Autenticado | Documentos de ámbito `DOCENTE` o `CARRERA` filtrados por período/carrera/docente. |
| `POST` | `/portfolio` | Autenticado | Crea una instancia respetando `cardinality` y aplicando herencia desde padre. |
| `POST` | `/{uuid}/sync-parent` | Autenticado | Re-sincroniza campos heredados desde la versión vigente del documento padre. |
| `GET` | `/portfolio/tray` | Autoridades / Admin | Bandeja unificada multi-documento con filtros por plantilla, período, carrera y estado. |
| `GET` | `/portfolio/analytics` | Autoridades / Admin | Matriz agregada de cumplimiento CACES por tipo de documento y estado. |

---

## 5. Arquitectura Frontend y Flujo UX/UI (Modern Enterprise Docs)

```mermaid
flowchart TD
    PD["Portafolio Docente\n/documentacion/mis-proyectos"] --> T1["Pestana: Mis Asignaturas / Aprobados"]
    PD --> T2["Pestana: Gestion Docente\n(ScopeDocumentsPanel: DOCENTE)"]
    T1 --> EXP["Expediente de Asignatura\n/documentacion/expediente/:idExpediente"]
    EXP --> U1["Instrumentos Unicos (1:1)\nPEA Oficial, Plan Analitico + Sincronizar"]
    EXP --> U2["Instrumentos Seriados (1:N)\nGuias APE #1..N, Guias de Estudio"]
    U1 --> WS["DocumentWorkspace\nHidratacion SIGAFI agnostica"]
    U2 --> WS
    T2 --> WS

    SUP["Supervision y Portafolio Curricular\n/documentacion"] --> S1["Programas de Estudio (PEA)"]
    SUP --> S2["Portafolio Multi-Documento\n(MultiDocumentSupervisionTray + Matriz CACES)"]
    SUP --> S3["Gestion de Carrera\n(ScopeDocumentsPanel: CARRERA)"]
    S2 --> WS
    S3 --> WS
```

### Componentes y Servicios Incorporados
* **Capa de Servicios:** `web/src/services/documentPortfolioService.ts` (fachada Axios tipada en `snake_case` para los 16 endpoints).
* **`ExpedienteAsignaturaPage.tsx`** (`/documentacion/expediente/:idExpediente`): folio unificado con ficha clave-valor `<dl>`, tabla de instrumentos 1:1 con puntos discretos, conteo de firmas, alerta y botón `Sincronizar` cuando el PEA padre se actualiza, y sección de instrumentos seriados 1:N.
* **`ScopeDocumentsPanel.tsx`**: componente reutilizable sobre tablas limpias para documentos de ámbito `DOCENTE` (*Seguimiento de Tutorías*) y `CARRERA` (*Informe de Acompañamiento Académico de Carrera*).
* **`MultiDocumentSupervisionTray.tsx`**: integrado en `SupervisionCurricularPage.tsx` junto a la bandeja PEA y `Gestión de Carrera`, mostrando la matriz compacta de cumplimiento CACES por plantilla y la tabla filtrable de instancias.
* **`DocumentWorkspace.tsx`**: hidratación de `preloadedData` abierta a cualquier instrumento de asignatura (eliminando la restricción exclusiva a `PEA_OFICIAL`).

---

## 6. Guía Operativa: Incorporación de un Nuevo Documento Institucional

Para habilitar un nuevo instrumento (por ejemplo, `GUIA_APE` o `GUIA_ESTUDIO`) sin modificar el esquema SQL ni agregar controladores:

1. **Registrar la plantilla** en `doc_document_templates` (o desde `/admin/plantillas`) definiendo:
   * `code`, `name`, `html_content`, `custom_css`, `collaborative_fields_json`.
   * `scope_type`: `ASIGNATURA`, `DOCENTE` o `CARRERA`.
   * `cardinality`: `SINGLE` (1:1) o `MULTIPLE` (1:N).
   * `workflow_config_json`: etapas, roles y bandera `finalizes: true` en la etapa final.
   * `signature_policy_json`: slots obligatorios y orden de firma.
   * `inheritance_config_json` (opcional): `sourceTemplateCode` y `fieldMappings`.
2. **Validación normativa opcional:** si el documento exige reglas matemáticas o de negocio propias, implementar `IDocumentValidator` con el `TemplateCode` correspondiente y registrarlo en `Program.cs`.
3. **Activación automática:** el documento aparece automáticamente en `ExpedienteAsignaturaPage` (si `scope_type = ASIGNATURA`) o en `ScopeDocumentsPanel` (si `DOCENTE`/`CARRERA`), en `MultiDocumentSupervisionTray`, en las analíticas CACES, con CoWork Yjs y con firma digital multi-etapa.

---

## 7. Depuración Estructural Complementaria: Eliminación del Módulo de Notas Rápidas

De forma previa a la evolución multi-documento, se retiró completamente el módulo residual de notas rápidas / bandeja Inbox del calendario por carecer de utilidad operativa en el flujo curricular:

* **Persistencia:** eliminadas las columnas `notaDetalle` y `ordenBandeja` y el índice `idx_cal_nota_bandeja` de `doc_calendario_eventos_normativos` en `01_sistema_base.sql`, `DocCalendarioEventoNormativo.cs`, `DocCalendarioConfigurations.cs` y `Migrations/`.
* **Backend:** eliminados los endpoints `GET /api/calendario/usuario/notas`, `PATCH /api/calendario/usuario/eventos/{uuid}/inbox` y `PATCH /api/calendario/usuario/notas/reordenar` en `CalendarioController.cs`, `ICalendarioService.cs` y `CalendarioService.cs`.
* **Frontend:** eliminados `StickyNotesFloatingButton`, `InboxView`, `PlanificacionPopover`, `useStickyNotes` y todas las referencias en `DashboardLayout.tsx`, `CalendarioPage.tsx`, `calendarioService.ts` y hojas de estilo asociadas.

---

## 8. Implementación de Referencia: Formato Plan Analítico 2026 (`PLAN_ANALITICO`)

El `PLAN_ANALITICO` constituye el primer documento completo integrado de extremo a extremo sobre la arquitectura multi-documento (con 0 tablas SQL nuevas), siguiendo el formato oficial `2 FORMATO PLAN ANALITICO 2026.docx`:

* **Panel Editable de Plantillas (`/admin/documentos`):** los 7 bloques (`plan_analitico_general_section` a `plan_analitico_signatures_section`) disponen de renderizadores interactivos en el lienzo, panel lateral de propiedades (`PlanAnaliticoProperties.tsx` conectado en `BlockProperties.tsx`) y generador HTML Handlebars dinámico (`planAnaliticoGenerators.ts` + `PLAN_ANALITICO.html`) con soporte `@page plan_landscape` para la Matriz de 19 Semanas (Sección 4) y orientación vertical para las secciones 1–3 y 5–7.
* **Workspace Docente (`web/src/components/DOSIER/sections/planAnalitico/`):** 7 componentes editables con `CoWorkField` / `CoWorkEditor` registrados en `DocumentComponentRegistry.ts` y unificados en `DocumentTemplateRegistry.ts` bajo los mismos IDs del Panel Editable: Datos Informativos 2x5, Objetivo General, Resultados de Aprendizaje (`Inicial / Medio / Alto`), Matriz de 19 Semanas (horas totales y horas/semana, unidades, temas y evaluaciones `E.1`/`E.2`/`E.3`), Adaptación Curricular (`Aplica` / `No aplica`) + Recursos Didácticos, Evaluación normativa (10.00 / 10.00 / 10.00) y Firmas de Responsabilidad a 3 niveles (Docente -> Coordinador de Carrera -> Coordinador Académico).
* **Herencia y Validación Backend:** `ExpedienteDocumentDataProvider` enriquece automáticamente créditos, modalidad, nivel, correo docente y horas semanales (sobre 19 semanas) desde SIGAFI y `DocPeas`; `PlanAnaliticoValidator` (`IDocumentValidator`) verifica la completitud estructural antes de permitir la transición a `EnRevision`.
