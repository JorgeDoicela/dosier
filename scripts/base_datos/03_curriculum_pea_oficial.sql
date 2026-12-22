-- =============================================================================
-- DOSIER: ARQUITECTURA OFICIAL DEL PROGRAMA DE ESTUDIO DE LA ASIGNATURA (PEA)
-- Formato oficial institucional normalizado (Secciones a - k)
-- Base de datos: sigafi_es | Motor: MySQL 8.0+ / MariaDB 10.5+ | Prefijo: 'doc_'
-- =============================================================================

USE sigafi_es;

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

-- -----------------------------------------------------------------------------
-- 1. LIMPIEZA CONTROLADA DE TABLAS DEL PEA Y WORKFLOW
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_doc_pea_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_prerrequisitos_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_unidades_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_temas_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_rda_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_practicas_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_evaluaciones_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_biblio_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_observaciones_uuid;
DROP TRIGGER IF EXISTS trg_doc_pea_trazabilidad_uuid;

DROP TABLE IF EXISTS
    doc_pea_trazabilidad,
    doc_pea_observaciones,
    doc_pea_bibliografia,
    doc_pea_evaluaciones,
    doc_pea_actividades_practicas,
    doc_pea_resultados_aprendizaje,
    doc_pea_temas,
    doc_pea_unidades,
    doc_pea_prerrequisitos,
    doc_pea;

-- =============================================================================
-- NÚCLEO CURRICULAR: PEA (PROGRAMA DE ESTUDIO DE LA ASIGNATURA)
-- =============================================================================

CREATE TABLE doc_pea (
    idPea                   INT             AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)     NOT NULL UNIQUE,
    idExpediente            INT             NULL COMMENT 'Vínculo al expediente curricular maestro',
    idCarrera               INT(11)         NOT NULL,
    idAsignatura            INT(11)         NOT NULL,
    idPeriodo               CHAR(7) CHARACTER SET latin1 NOT NULL,
    idAsignacion            INT(11)         NULL COMMENT 'Vínculo oficial a distributivo docente SIGAFI',
    idMalla                 INT(11)         NULL,
    idDetalleMalla          INT(11)         NULL,
    idNivel                 INT(11)         NULL,
    idModalidad             INT(11)         NULL,
    idSeccion               INT(11)         NULL,
    paralelo                VARCHAR(20)     NULL,
    fuenteMalla             VARCHAR(40)     NULL,
    snapshotCurricularJson  JSON            NULL COMMENT 'Snapshot inmutable de asignación, prerrequisitos y créditos',
    contenidoEstructuradoJson JSON          NULL COMMENT 'Contenido estructurado consolidado (unidades, temas, RDAs, prácticas, bibliografía, prerrequisitos y evaluaciones)',
    idDocenteElaborador     VARCHAR(20)     NULL,
    idDocenteColaborador    VARCHAR(20)     NULL COMMENT 'Cédula/ID SIGAFI del docente colaborador autorizado',
    nombreDocenteColaborador VARCHAR(255)   NULL COMMENT 'Nombre completo del docente colaborador',
    estadoColaboracion      VARCHAR(30)     NULL DEFAULT NULL COMMENT 'Estado de colaboración: Pendiente, Aprobada, Rechazada',
    fechaSolicitudColaboracion DATETIME     NULL COMMENT 'Fecha y hora de envío de la solicitud de colaboración',
    fechaRespuestaColaboracion DATETIME     NULL COMMENT 'Fecha y hora de resolución por el docente titular',
    motivoColaboracion      TEXT            NULL COMMENT 'Motivo u observación registrada durante la solicitud o respuesta',
    colaboradoresJson       JSON            NULL COMMENT 'Registro estructurado de múltiples colaboradores y trazabilidad colegiada',
    modalidad               VARCHAR(50)     NOT NULL DEFAULT 'Presencial',
    unidadOrganizacion      VARCHAR(100)    NULL,
    semestreNivel           VARCHAR(20)     NULL,
    totalHorasAsignatura    DECIMAL(6,2)    NOT NULL DEFAULT 0.00,
    creditos                DECIMAL(4,2)    NOT NULL DEFAULT 0.00,
    
    -- Componentes pedagógicos globales (Sección a)
    horasContactoDocente    DECIMAL(6,2)    NOT NULL DEFAULT 0.00 COMMENT 'CD - Contacto Docente',
    horasPracticoExperimental DECIMAL(6,2)  NOT NULL DEFAULT 0.00 COMMENT 'APE - Práctico Experimental',
    horasAutonomo           DECIMAL(6,2)    NOT NULL DEFAULT 0.00 COMMENT 'AA - Aprendizaje Autónomo',
    
    -- Secciones descriptivas pedagógicas
    objetivoAsignatura      TEXT            NULL COMMENT 'Sección b) Objetivo de la asignatura',
    metodologiaEnsenanza    TEXT            NULL COMMENT 'Sección g) Estrategias metodológicas',
    recursosDidacticos      TEXT            NULL COMMENT 'Sección g) Recursos didácticos e informatización',
    evaluacionAprendizaje   TEXT            NULL COMMENT 'Sección i) Evaluación del aprendizaje y ponderaciones',
    
    estado                  ENUM('Borrador', 'EnRevision', 'RevisadoCoord', 'RevisadoAcad', 'Observado', 'Corregido', 'Aprobado', 'Publicado', 'Rechazado') NOT NULL DEFAULT 'Borrador',
    version                 INT             NOT NULL DEFAULT 1,
    activo                  TINYINT(1)      NOT NULL DEFAULT 1,
    fechaCreacion           TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaModificacion       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    -- Firmas institucionales de responsabilidad (Sección k — Ley 67 Ecuador)
    firmaElaboradoDocente   VARCHAR(255)    NULL COMMENT 'Código oficial DFRM de firma digital (Ley 67) del Docente Elaborador',
    fechaElaborado          DATETIME        NULL,
    firmaRevisadoCoord      VARCHAR(255)    NULL COMMENT 'Código oficial DFRM de firma digital (Ley 67) del Coordinador de Carrera',
    fechaRevisadoCoord      DATETIME        NULL,
    firmaRevisadoAcad       VARCHAR(255)    NULL COMMENT 'Código oficial DFRM de firma digital (Ley 67) de la Comisión Académica',
    fechaRevisadoAcad       DATETIME        NULL,
    firmaAprobadoVicerrector VARCHAR(255)   NULL COMMENT 'Código oficial DFRM de firma digital (Ley 67) del Vicerrector Académico',
    fechaAprobado           DATETIME        NULL,
    
    INDEX idx_pea_carrera_asig (idCarrera, idAsignatura, idPeriodo),
    INDEX idx_pea_asignacion_version (idAsignacion, version),
    INDEX idx_pea_colaborador (idDocenteColaborador, estadoColaboracion),
    INDEX idx_pea_expediente (idExpediente),
    FOREIGN KEY (idExpediente) REFERENCES doc_expedientes_curriculares(idExpediente) ON DELETE SET NULL,
    FOREIGN KEY (idCarrera) REFERENCES carreras(idCarrera) ON DELETE RESTRICT,
    FOREIGN KEY (idAsignatura) REFERENCES asignaturas(idAsignatura) ON DELETE RESTRICT,
    FOREIGN KEY (idPeriodo) REFERENCES periodos(idPeriodo) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='PEA — Programa de Estudio de la Asignatura Oficial';

CREATE TRIGGER trg_doc_pea_uuid BEFORE INSERT ON doc_pea FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- =============================================================================
-- WORKFLOW INSTITUCIONAL: OBSERVACIONES Y TRAZABILIDAD DEL PEA
-- =============================================================================

-- Bandeja de observaciones emitidas por Coordinación / Comisión
CREATE TABLE doc_pea_observaciones (
    idObservacion           INT             AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)     NOT NULL UNIQUE,
    idPea                   INT             NOT NULL,
    idUsuarioObservador     INT(11)         NULL,
    rolObservador           VARCHAR(50)     NOT NULL DEFAULT 'CoordinadorCarrera',
    seccionAfectada         VARCHAR(100)    NOT NULL COMMENT 'Objetivo, Unidades, Metodologia, Evaluacion, Bibliografia, etc.',
    textoObservacion        TEXT            NOT NULL,
    estado                  ENUM('Pendiente', 'Subsanada', 'Desestimada') NOT NULL DEFAULT 'Pendiente',
    respuestaDocente        TEXT            NULL,
    fechaObservacion        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaResolucion         DATETIME        NULL,
    
    INDEX idx_obs_pea (idPea),
    FOREIGN KEY (idPea) REFERENCES doc_pea(idPea) ON DELETE CASCADE,
    FOREIGN KEY (idUsuarioObservador) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Observaciones formales emitidas durante la revisión del PEA';

CREATE TRIGGER trg_doc_pea_observaciones_uuid BEFORE INSERT ON doc_pea_observaciones FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- Historial inmutable de trazabilidad de estados y auditoría
CREATE TABLE doc_pea_trazabilidad (
    idTrazabilidad          INT             AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)     NOT NULL UNIQUE,
    idPea                   INT             NOT NULL,
    idUsuario               INT(11)         NULL,
    estadoAnterior          VARCHAR(50)     NOT NULL,
    estadoNuevo             VARCHAR(50)     NOT NULL,
    motivo                  TEXT            NULL,
    hashIntegridadSha256    VARCHAR(64)     NULL COMMENT 'Hash SHA-256 de la versión en el momento de la transición',
    fechaTransicion         TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    INDEX idx_traza_pea (idPea),
    FOREIGN KEY (idPea) REFERENCES doc_pea(idPea) ON DELETE CASCADE,
    FOREIGN KEY (idUsuario) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Trazabilidad y auditoría cronológica del ciclo de vida del PEA';

CREATE TRIGGER trg_doc_pea_trazabilidad_uuid BEFORE INSERT ON doc_pea_trazabilidad FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- =============================================================================
-- SEEDER DE PLANTILLA INSTITUCIONAL OFICIAL DEL PEA (MOTOR DOCUMENTAL DOSIER)
-- =============================================================================
SET @id_sistema_dosier := (SELECT idSistema FROM rbac_sistema WHERE LOWER(codigo) = 'dosier' LIMIT 1);

INSERT INTO doc_document_templates (
    id_sistema,
    code,
    name,
    description,
    html_content,
    category,
    version,
    requires_lopdp,
    supports_blind_mode,
    requires_traceability,
    requires_signature,
    signature_type,
    scope_type,
    cardinality,
    workflow_config_json,
    signature_policy_json,
    inheritance_config_json,
    filename_pattern,
    collaborative_fields_json,
    is_active
) VALUES (
    @id_sistema_dosier,
    'PEA_OFICIAL',
    'Programa de Estudio de la Asignatura (PEA)',
    'Formato institucional oficial del Programa de Estudio de la Asignatura (PEA) para carreras del ISTPET. Estructura curricular oficial secciones A a K según el Modelo Educativo institucional.',
    '<!-- Plantilla oficial de fábrica PEA ISTPET -->',
    90, -- DocumentCategory.PeaCurricular
    1,
    1, -- requires_lopdp
    0, -- supports_blind_mode
    1, -- requires_traceability
    1, -- requires_signature
    'DOSIER',
    'ASIGNATURA',
    'SINGLE',
    '{"steps":[{"order":1,"state":"EnRevision","role":"dosier_docente","label":"Elaboración Docente"},{"order":2,"state":"RevisadoCoord","role":"dosier_coord_carrera","label":"Aval de Carrera","canObserve":true},{"order":3,"state":"RevisadoAcad","role":"dosier_coord_acad","label":"Aval Académico","canObserve":true},{"order":4,"state":"Aprobado","role":"dosier_vicerrector","label":"Legalización Vicerrectoral","canObserve":true,"finalizes":true}]}',
    '{"layout":"matrix_4","slots":[{"order":1,"key":"ELABORADO","role":"dosier_docente","label":"Elaborado por","required":true},{"order":2,"key":"REVISADO_CARRERA","role":"dosier_coord_carrera","label":"Revisado Coordinación de Carrera","required":true},{"order":3,"key":"REVISADO_ACADEMICO","role":"dosier_coord_acad","label":"Revisado Coordinación Académica","required":true},{"order":4,"key":"APROBADO","role":"dosier_vicerrector","label":"Aprobado Vicerrectorado","required":true}]}',
    NULL,
    'PEA_{carrera}_{asignatura}_{periodo}',
    '["objetivo_asignatura", "prerrequisitos", "rdas_carrera", "rdas_asignatura", "contenidos_unidades", "metodologia_propuesta", "recursos_didacticos", "actividades_practicas", "sistema_evaluacion", "bibliografia_basica", "bibliografia_consulta"]',
    1
) ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    category = VALUES(category),
    requires_lopdp = VALUES(requires_lopdp),
    requires_signature = VALUES(requires_signature),
    scope_type = VALUES(scope_type),
    cardinality = VALUES(cardinality),
    workflow_config_json = VALUES(workflow_config_json),
    signature_policy_json = VALUES(signature_policy_json),
    inheritance_config_json = VALUES(inheritance_config_json),
    filename_pattern = VALUES(filename_pattern),
    collaborative_fields_json = VALUES(collaborative_fields_json),
    is_active = 1;

-- 2. FORMATO PLAN ANALÍTICO 2026
INSERT INTO doc_document_templates (
    id_sistema, code, name, description, html_content, category, version,
    requires_lopdp, supports_blind_mode, requires_traceability, requires_signature,
    signature_type, scope_type, cardinality, workflow_config_json, signature_policy_json, inheritance_config_json,
    filename_pattern, collaborative_fields_json, is_active
) VALUES (
    @id_sistema_dosier,
    'PLAN_ANALITICO',
    '2. Formato Plan Analítico 2026',
    'Formato institucional oficial del Plan Analítico de la Asignatura 2026 para carreras del ISTPET.',
    '<!-- Plantilla oficial de fábrica Plan Analítico 2026 ISTPET -->',
    90, -- DocumentCategory.PeaCurricular
    1, 1, 0, 1, 1, 'DOSIER',
    'ASIGNATURA',
    'SINGLE',
    '{"steps":[{"order":1,"state":"EnRevision","role":"dosier_docente","label":"Elaboración Docente"},{"order":2,"state":"RevisadoCoord","role":"dosier_coord_carrera","label":"Revisión Coordinación de Carrera","canObserve":true},{"order":3,"state":"Aprobado","role":"dosier_coord_acad","label":"Aprobación Coordinación Académica","canObserve":true,"finalizes":true}]}',
    '{"layout":"matrix_3","slots":[{"order":1,"key":"ELABORADO","role":"dosier_docente","label":"Elaborado por","required":true},{"order":2,"key":"REVISADO_CARRERA","role":"dosier_coord_carrera","label":"Revisado Coordinación de Carrera","required":true},{"order":3,"key":"APROBADO","role":"dosier_coord_acad","label":"Aprobado Coordinación Académica","required":true}]}',
    '{"sourceTemplateCode":"PEA_OFICIAL","fieldMappings":{"ObjetivoGeneral":"ObjetivoAsignatura","ResultadosAprendizaje":"ResultadosAprendizaje","Unidades":"Unidades","RecursosDidacticos":"RecursosDidacticos","HorasDocencia":"HorasContactoDocente","HorasPractico":"HorasPracticoExperimental","HorasAutonomo":"HorasAutonomo","TotalHoras":"TotalHorasAsignatura"}}',
    'PLAN_ANALITICO_{carrera}_{asignatura}_{periodo}',
    '["CodigoCarrera", "NombreAsignatura", "Carrera", "PeriodoAcademico", "Modalidad", "Nivel", "Creditos", "ProfesorResponsable", "HorarioTutoria", "EmailDocente", "ObjetivoGeneral", "ResultadosAprendizaje", "HorasDocencia", "HorasPractico", "HorasAutonomo", "TotalHoras", "Unidades", "AdaptacionCurricular", "AdaptacionDetalle", "RecursosDidacticos", "MatrizEvaluacion", "FirmaElaboradoDocente", "FirmaRevisadoCoord", "FirmaAprobadoAcad"]',
    1
) ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    category = VALUES(category),
    requires_lopdp = VALUES(requires_lopdp),
    requires_signature = VALUES(requires_signature),
    scope_type = VALUES(scope_type),
    cardinality = VALUES(cardinality),
    workflow_config_json = VALUES(workflow_config_json),
    signature_policy_json = VALUES(signature_policy_json),
    inheritance_config_json = VALUES(inheritance_config_json),
    filename_pattern = VALUES(filename_pattern),
    collaborative_fields_json = VALUES(collaborative_fields_json),
    is_active = 1;

-- 3. FORMATO SEGUIMIENTO DE TUTORÍAS ACADÉMICAS 2026
INSERT INTO doc_document_templates (
    id_sistema, code, name, description, html_content, category, version,
    requires_lopdp, supports_blind_mode, requires_traceability, requires_signature,
    signature_type, scope_type, cardinality, workflow_config_json, signature_policy_json, inheritance_config_json,
    filename_pattern, collaborative_fields_json, is_active
) VALUES (
    @id_sistema_dosier,
    'SEGUIMIENTO_TUTORIAS',
    '3. Formato Seguimiento de Tutorías Académicas 2026',
    'Formato institucional oficial para el registro, acompañamiento y seguimiento de tutorías académicas del ISTPET.',
    '<!-- Plantilla oficial de fábrica Seguimiento de Tutorías Académicas 2026 ISTPET -->',
    90, -- DocumentCategory.PeaCurricular
    1, 1, 0, 1, 1, 'DOSIER',
    'DOCENTE',
    'SINGLE',
    '{"steps":[{"order":1,"state":"EnRevision","role":"dosier_docente","label":"Registro Docente"},{"order":2,"state":"Aprobado","role":"dosier_coord_carrera","label":"Validación Coordinación de Carrera","canObserve":true,"finalizes":true}]}',
    '{"layout":"matrix_2","slots":[{"order":1,"key":"ELABORADO","role":"dosier_docente","label":"Docente Tutor","required":true},{"order":2,"key":"APROBADO","role":"dosier_coord_carrera","label":"Coordinación de Carrera","required":true}]}',
    NULL,
    'TUTORIAS_{carrera}_{docente}_{periodo}',
    '["cabecera_docente", "matriz_tutorias", "firmas_responsabilidad"]',
    1
) ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    category = VALUES(category),
    requires_lopdp = VALUES(requires_lopdp),
    requires_signature = VALUES(requires_signature),
    scope_type = VALUES(scope_type),
    cardinality = VALUES(cardinality),
    workflow_config_json = VALUES(workflow_config_json),
    signature_policy_json = VALUES(signature_policy_json),
    inheritance_config_json = VALUES(inheritance_config_json),
    filename_pattern = VALUES(filename_pattern),
    collaborative_fields_json = VALUES(collaborative_fields_json),
    is_active = 1;

-- 4. FORMATO INFORME DE ACOMPAÑAMIENTO ACADÉMICO DE CARRERA 26-26
INSERT INTO doc_document_templates (
    id_sistema, code, name, description, html_content, category, version,
    requires_lopdp, supports_blind_mode, requires_traceability, requires_signature,
    signature_type, scope_type, cardinality, workflow_config_json, signature_policy_json, inheritance_config_json,
    filename_pattern, collaborative_fields_json, is_active
) VALUES (
    @id_sistema_dosier,
    'INFORME_ACOMPANAMIENTO_CARRERA',
    '6. Informe de Acompañamiento Académico de Carrera 26-26',
    'Formato institucional oficial para el informe de acompañamiento académico de carrera de la Unidad Académica del ISTPET.',
    '<!-- Plantilla oficial de fábrica Informe de Acompañamiento Académico de Carrera 26-26 ISTPET -->',
    90, -- DocumentCategory.PeaCurricular
    1, 1, 0, 1, 1, 'DOSIER',
    'CARRERA',
    'SINGLE',
    '{"steps":[{"order":1,"state":"EnRevision","role":"dosier_coord_carrera","label":"Elaboración Coordinación de Carrera"},{"order":2,"state":"Aprobado","role":"dosier_coord_acad","label":"Aprobación Coordinación Académica","canObserve":true,"finalizes":true}]}',
    '{"layout":"matrix_2","slots":[{"order":1,"key":"ELABORADO","role":"dosier_coord_carrera","label":"Coordinación de Carrera","required":true},{"order":2,"key":"APROBADO","role":"dosier_coord_acad","label":"Coordinación Académica","required":true}]}',
    NULL,
    'INFORME_ACOMPANAMIENTO_{carrera}_{periodo}',
    '["datos_informativos", "nomina_tutores", "nomina_docentes_aporte", "gestion_academica", "conclusiones", "firmas_responsabilidad"]',
    1
) ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    category = VALUES(category),
    requires_lopdp = VALUES(requires_lopdp),
    requires_signature = VALUES(requires_signature),
    scope_type = VALUES(scope_type),
    cardinality = VALUES(cardinality),
    workflow_config_json = VALUES(workflow_config_json),
    signature_policy_json = VALUES(signature_policy_json),
    inheritance_config_json = VALUES(inheritance_config_json),
    filename_pattern = VALUES(filename_pattern),
    collaborative_fields_json = VALUES(collaborative_fields_json),
    is_active = 1;

SET FOREIGN_KEY_CHECKS = 1;
SET SQL_SAFE_UPDATES = 1;
