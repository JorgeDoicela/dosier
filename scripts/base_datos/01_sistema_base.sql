-- =============================================================================
--  PLATAFORMA COMPARTIDA MULTI-SISTEMA ('doc_*') — DOSIER (9) Y DIITRA (10)
--  Base de Datos: sigafi_es | Motor: MySQL 5.7+ / 8.0+ / MariaDB 10.5+
--  Contrato maestro de tablas transversales (id_sistema -> rbac_sistema.idSistema)
--  y firma única institucional (doc_user_signature_profiles).
--
--  ARQUITECTURA COMPARTIDA (NO DUPLICAR TABLAS):
--    - Este archivo es la ÚNICA fuente de verdad para todas las tablas 'doc_*'
--      compartidas entre DOSIER (id_sistema = 9) y DIITRA (id_sistema = 10):
--      auditoría, notificaciones, usuarios/LOPDP, configuración, motor documental,
--      firmas, cowork Yjs, correo, calendario y feedback.
--    - NO crear ni duplicar tablas 'doc_*' en el repositorio DIITRA ni en otros
--      scripts; cualquier columna o cambio estructural transversal se define aquí.
--  ORDEN DE EJECUCIÓN:
--    1) dosier/scripts/base_datos/01_sistema_base.sql  (este script)
--    2) diitra/scripts/base_datos/esquema_base_diitra.sql (solo 'inv_*' y semillas)
-- =============================================================================

USE sigafi_es;

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

-- Garantizar registro idempotente de 'dosier' en rbac_sistema antes de FKs y semillas
INSERT INTO rbac_sistema (codigo, detalle, url, icono)
SELECT 'dosier', 'Gestión Curricular y Acreditación ISTPET', '/', 'description'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM rbac_sistema WHERE LOWER(codigo) = 'dosier');

SET @id_sistema_dosier := COALESCE((SELECT idSistema FROM rbac_sistema WHERE LOWER(codigo) = 'dosier' LIMIT 1), 9);

-- =============================================================================
-- LIMPIEZA PREVIA (Tablas y Triggers del módulo 'doc_')
-- =============================================================================

DROP TRIGGER IF EXISTS trg_doc_notif_uuid;
DROP TRIGGER IF EXISTS trg_doc_usermeta_uuid;
DROP TRIGGER IF EXISTS trg_doc_lopdp_auditoria_uuid;
DROP TRIGGER IF EXISTS trg_doc_email_tpl_uuid;
DROP TRIGGER IF EXISTS trg_doc_email_grp_uuid;
DROP TRIGGER IF EXISTS trg_doc_email_hist_uuid;
DROP TRIGGER IF EXISTS trg_doc_cal_norm_uuid;
DROP TRIGGER IF EXISTS trg_doc_feedback_uuid;

DROP TABLE IF EXISTS
    -- Grupo K (Seguridad, Notificaciones y Feedback)
    doc_feedback_reportes,
    doc_lopdp_auditoria_datos,
    doc_notificaciones,
    doc_usuarios_metadata,
    doc_config_general,
    doc_audit_admin,
    doc_email_templates,
    doc_email_grupos,
    doc_email_historial,
    doc_password_recovery_tokens,

    -- DOSIER Document Engine (Plantillas, Instancias Multi-Documento y Auditoría)
    doc_document_audit,
    doc_documentos_firmas,
    doc_documento_colaboradores,
    doc_documento_relaciones,
    doc_documento_trazabilidad,
    doc_documento_observaciones,
    doc_documentos_instancias,
    doc_document_template_versions,
    doc_document_templates,
    doc_user_signature_profiles,

    -- DOSIER CoWork (Coordinación Team Pulse & Colaboración)
    doc_collaboration_comments,
    doc_documentos_secciones_metadata,
    doc_cowork_updates,
    doc_cowork_sesiones,
    doc_cowork_documentos,

    -- Módulo Calendario (orden inverso por FK)
    doc_calendario_alertas_enviadas,
    doc_calendario_eventos_normativos;

-- =============================================================================
-- SECCIÓN: AUDITORÍA ADMINISTRATIVA Y FORENSE (CACES/SENESCYT)
-- =============================================================================

CREATE TABLE doc_audit_admin (
    idAudit            INT AUTO_INCREMENT PRIMARY KEY,
    id_sistema         INT(11) NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    idUsuarioAdmin     INT NULL,
    idUsuarioAfectado  INT NULL,
    accion             VARCHAR(100) NOT NULL,
    modulo             VARCHAR(100),
    detalle            TEXT,
    ipOrigen           VARCHAR(45),
    userAgent          TEXT,
    valoresAnteriores  TEXT, -- Snapshot JSON del estado previo
    valoresNuevos      TEXT, -- Snapshot JSON del estado posterior
    fecha              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_doc_audit_admin_sistema_fecha (id_sistema, fecha),
    CONSTRAINT fk_doc_audit_admin_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    FOREIGN KEY (idUsuarioAdmin) REFERENCES usuarios(idUsuario) ON DELETE SET NULL,
    FOREIGN KEY (idUsuarioAfectado) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =============================================================================
-- GRUPO K: NOTIFICACIONES, SEGURIDAD Y METADATA
-- =============================================================================

CREATE TABLE doc_notificaciones (
    idNotificacion   INT          AUTO_INCREMENT PRIMARY KEY,
    id_sistema       INT(11)      NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid             VARCHAR(36)  NOT NULL,
    entidad_tipo     VARCHAR(50)  NULL         COMMENT 'Tipo de entidad origen (PROYECTO, EXPEDIENTE, PEA, CONVOCATORIA)',
    entidad_id       VARCHAR(64)  NULL         COMMENT 'ID o UUID de la entidad origen',
    destinatario     INT(11)      NOT NULL,
    tipoDestinatario ENUM('Usuario','Profesor','Alumno') NOT NULL DEFAULT 'Usuario',
    categoria        VARCHAR(50)  NOT NULL DEFAULT 'SISTEMA',
    prioridad        VARCHAR(20)  NOT NULL DEFAULT 'NORMAL',
    titulo           VARCHAR(255) NOT NULL,
    mensaje          TEXT,
    urlAccion        VARCHAR(255) NULL,
    leido            TINYINT(1)   DEFAULT 0,
    fechaEnvio       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    fechaLectura     TIMESTAMP    NULL,
    version          INT          DEFAULT 1,
    UNIQUE KEY uq_notif_uuid (uuid),
    KEY idx_doc_notif_sistema_dest (id_sistema, destinatario, leido, fechaEnvio),
    KEY idx_doc_notif_entidad (id_sistema, entidad_tipo, entidad_id),
    CONSTRAINT fk_doc_notif_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    FOREIGN KEY (destinatario) REFERENCES usuarios(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='[SISTEMA] Notificaciones con prioridad y redirección (Deep Linking)';

CREATE TRIGGER trg_doc_notif_uuid
BEFORE INSERT ON doc_notificaciones FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

CREATE TABLE doc_usuarios_metadata (
    idMetadata           INT          AUTO_INCREMENT PRIMARY KEY,
    uuid                 VARCHAR(36)     NOT NULL,
    idUsuario            INT(11)      NOT NULL UNIQUE,
    aceptoTerminosFirma  TINYINT(1)   DEFAULT 0 COMMENT 'Consentimiento explícito para el uso de la firma digital en memoria RAM',
    fechaConsentimientoFirma TIMESTAMP NULL,
    elegible             TINYINT(1)   NOT NULL DEFAULT 1 COMMENT 'Indica si la persona es elegible para comunicaciones y grupos operativos',
    configuracion        JSON         NULL,
    fechaRegistro        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    fechaUltimoAcceso    TIMESTAMP    NULL,
    version              INT          DEFAULT 1,
    UNIQUE KEY uq_usermeta_uuid (uuid),
    KEY idx_doc_usr_meta_elegible (elegible),
    FOREIGN KEY (idUsuario) REFERENCES usuarios(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='[SISTEMA] Metadatos de Usuario y Firma Electrónica';

-- NOTA LOPDP INSTITUCIONAL (SIGAFI):
-- El consentimiento informado y los términos de protección de datos se gestionan
-- centralizadamente en las tablas institucionales de SIGAFI:
-- pd_categorias_terminos_condiciones, pd_terminos_condiciones y pd_aceptaciones_usuarios.
-- DOSIER no crea una tabla local redundante de consentimientos.

CREATE TABLE doc_lopdp_auditoria_datos (
    idAuditoriaDatos     INT          AUTO_INCREMENT PRIMARY KEY,
    id_sistema           INT(11)      NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid                 VARCHAR(36)  NOT NULL UNIQUE,
    idUsuarioActor       INT(11)      NULL COMMENT 'Usuario que accede al dato (ej. Administrador o Director)',
    idUsuarioAfectado    INT(11)      NOT NULL COMMENT 'El titular de los datos personales expuestos',
    tablaAfectada        VARCHAR(100) NOT NULL,
    columnaAfectada      VARCHAR(100) NULL COMMENT 'Columna sensible (ej: rutaFirmaP12, telefono)',
    operacion            ENUM('LECTURA', 'ESCRITURA', 'ELIMINACION', 'DESCARGA') NOT NULL,
    motivo               VARCHAR(255) NULL COMMENT 'Propósito legal o administrativo (ej: Validacion de Carga Horaria CACES)',
    ipDireccion          VARCHAR(45)  NULL,
    userAgent            VARCHAR(255) NULL,
    fechaAcceso          TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    KEY idx_doc_lopdp_sistema_fecha (id_sistema, fechaAcceso),
    CONSTRAINT fk_doc_lopdp_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    FOREIGN KEY (idUsuarioActor) REFERENCES usuarios(idUsuario) ON DELETE SET NULL,
    FOREIGN KEY (idUsuarioAfectado) REFERENCES usuarios(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='[LOPDP] Registro inalterable de acceso a datos sensibles (Auditoría CACES)';

CREATE TRIGGER trg_doc_usermeta_uuid BEFORE INSERT ON doc_usuarios_metadata FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

CREATE TRIGGER trg_doc_lopdp_auditoria_uuid BEFORE INSERT ON doc_lopdp_auditoria_datos FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

CREATE TABLE doc_password_recovery_tokens (
    id_token              INT          AUTO_INCREMENT PRIMARY KEY,
    id_usuario            INT(11)      NOT NULL,
    token_hash            VARCHAR(64)  NOT NULL,
    fecha_creacion        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_expiracion      DATETIME     NOT NULL,
    utilizado             TINYINT(1)   NOT NULL DEFAULT 0,
    fecha_utilizado       DATETIME     NULL,
    ip_creacion           VARCHAR(45)  NULL,
    ip_utilizado          VARCHAR(45)  NULL,
    proposito             VARCHAR(30)  NOT NULL DEFAULT 'PASSWORD_RECOVERY' COMMENT 'PASSWORD_RECOVERY | PASSWORD_SECURITY_ALERT',
    UNIQUE KEY uk_recovery_token_hash (token_hash),
    FOREIGN KEY (id_usuario) REFERENCES usuarios(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='[SISTEMA] Token pool: tokens de recuperación y seguridad de contraseña';


-- CONFIGURACIÓN GENERAL (Llave-Valor multi-sistema)
CREATE TABLE doc_config_general (
    id_sistema  INT(11)      NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    Clave       VARCHAR(100) NOT NULL,
    Valor       LONGTEXT     NOT NULL,
    Descripcion VARCHAR(255) NULL,
    PRIMARY KEY (id_sistema, Clave),
    CONSTRAINT fk_doc_config_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='[SISTEMA] Configuración general llave-valor';


-- NÚCLEO: CONFIGURACIÓN DE INDICADORES (CACES/SENESCYT)


-- CIERRE DE SEGURIDAD PARA EL NÚCLEO V3
SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================
-- SECCIÓN: CATÁLOGOS INICIALES (SEED DATA)
-- ============================================================

-- Limpieza de catálogos para evitar duplicados en re-ejecución
SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

DELETE FROM doc_config_general WHERE id_sistema = @id_sistema_dosier;

SET FOREIGN_KEY_CHECKS = 1;

-- Configuración General Semilla (DOSIER — id_sistema = @id_sistema_dosier)
INSERT INTO doc_config_general (id_sistema, Clave, Valor, Descripcion) VALUES
(@id_sistema_dosier, 'DocumentMaintenance.RetentionDays', '1825',              'Cantidad de días de retención legal para evidencias físicas de documentos curriculares y PEA del CACES (por defecto 5 años / 1825 días).'),
(@id_sistema_dosier, 'Theme.GlobalConfigJson', '{"colors":{"primary":"#222c57","secondary":"#c4a857","text":"#1a1a1a","tableHeaderBg":"#222c57","tableHeaderColor":"#ffffff","accent":"#9ad3de"},"typography":{"fontFamily":"\'Calibri\', \'Open Sans\', Arial, sans-serif","baseSize":"10pt","lineHeight":"1.4"},"layout":{"marginTop":"3cm","marginBottom":"2cm","marginLeft":"2cm","marginRight":"2cm","landscapeMarginTop":"1.8cm","landscapeMarginLeft":"1.2cm"},"brand":{"showCoverPage":true,"logoScale":"100%"}}', 'Diseño y branding global institucional (colores, márgenes, tipografía).'),
(@id_sistema_dosier, 'Periodos.MaxVisibles', '3', 'Cantidad máxima de períodos académicos visibles en selectores operativos (0 = sin límite).'),
(@id_sistema_dosier, 'Periodos.MostrarFuturos', 'false', 'Permite mostrar períodos futuros pre-creados en los selectores operativos.'),
(@id_sistema_dosier, 'Periodos.DeshabilitadosJson', '[]', 'Lista JSON de códigos idPeriodo ocultos manualmente en selectores operativos.');

-- #############################################################################
-- SECCIÓN: DOSIER Document Engine — Plantillas y Auditoría Documental
-- #############################################################################

CREATE TABLE doc_document_templates (
    id                      INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema              INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    code                    VARCHAR(100)  NOT NULL COMMENT 'Código único por sistema (ej: PEA_OFICIAL, PROTOCOLO_INVESTIGACION)',
    name                    VARCHAR(255)  NOT NULL,
    description             TEXT,
    html_content            LONGTEXT      NOT NULL,
    custom_css              TEXT,
    collaborative_fields_json TEXT          NULL COMMENT 'JSON con los campos que usan CoWork (ej: ["antecedentes", "justificacion"])',
    theme_config_json       LONGTEXT      NULL COMMENT 'JSON que define los Design Tokens de tematización (colores, márgenes, tipografías)',
    version                 INT           NOT NULL DEFAULT 1,
    regulatory_code         VARCHAR(100)  NULL COMMENT 'Código normativo oficial CACES/ISTPET',
    category                INT           NOT NULL COMMENT 'Enum DocumentCategory',
    requires_lopdp          TINYINT(1)    NOT NULL DEFAULT 1,
    supports_blind_mode     TINYINT(1)    NOT NULL DEFAULT 0,
    requires_traceability   TINYINT(1)    NOT NULL DEFAULT 1,
    requires_signature      TINYINT(1)    NOT NULL DEFAULT 0,
    signature_type          VARCHAR(50)   NOT NULL DEFAULT 'DOSIER' COMMENT 'DOSIER, DIITRA, ECUADOR_P12, HIBRIDO',
    scope_type              VARCHAR(30)   NOT NULL DEFAULT 'ASIGNATURA' COMMENT 'Ámbito documental: ASIGNATURA, DOCENTE, CARRERA, INSTITUCIONAL',
    cardinality             VARCHAR(20)   NOT NULL DEFAULT 'SINGLE' COMMENT 'Cardinalidad por ámbito: SINGLE (1:1) o MULTIPLE (1:N)',
    workflow_config_json    LONGTEXT      NULL COMMENT 'Definición declarativa de etapas, transiciones y roles del workflow',
    signature_policy_json   LONGTEXT      NULL COMMENT 'Política declarativa de slots, orden y roles firmantes',
    inheritance_config_json LONGTEXT      NULL COMMENT 'Reglas declarativas de herencia de datos desde documento padre (ej. PEA -> Sílabo/Guía APE)',
    filename_pattern        VARCHAR(255)  NULL DEFAULT '{code}_{carrera}_{asignatura}_{periodo}' COMMENT 'Patrón de nomenclatura para el nombre de archivo y título del PDF',
    is_active               TINYINT(1)    NOT NULL DEFAULT 1,
    created_at              TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    updated_by              VARCHAR(100),
    UNIQUE KEY uq_doc_tpl_sistema_code (id_sistema, code),
    KEY idx_doc_tpl_regulatory_code (regulatory_code),
    KEY idx_doc_tpl_scope (id_sistema, scope_type, is_active),
    CONSTRAINT fk_doc_tpl_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE doc_document_template_versions (
    id                        INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema                INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema',
    template_id               INT           NOT NULL,
    template_code             VARCHAR(100)  NOT NULL,
    version                   INT           NOT NULL,
    html_content              LONGTEXT      NOT NULL,
    custom_css                LONGTEXT      NULL,
    collaborative_fields_json TEXT          NULL,
    theme_config_json         LONGTEXT      NULL,
    workflow_config_json      LONGTEXT      NULL,
    signature_policy_json     LONGTEXT      NULL,
    created_by                VARCHAR(100)  NULL,
    created_at                TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_doc_tpl_ver_code (id_sistema, template_code, version),
    KEY idx_doc_tpl_ver_template (template_id),
    CONSTRAINT fk_doc_tpl_ver_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_tpl_ver_template FOREIGN KEY (template_id) REFERENCES doc_document_templates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Historial inmutable de versiones de plantillas para fidelidad forense de documentos históricos';

CREATE TABLE doc_documentos_instancias (
    id                      INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema              INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid                    VARCHAR(36)   NOT NULL UNIQUE COMMENT 'UUID público de la instancia',
    template_code           VARCHAR(100)  NOT NULL,
    template_version        INT           NOT NULL,
    regulatory_code         VARCHAR(100)  NULL            COMMENT 'Snapshot inmutable del código normativo',
    entity_uuid             VARCHAR(36)   NOT NULL        COMMENT 'UUID de la entidad a la que pertenece (PEA, Expediente, Proyecto, etc)',
    entity_type             VARCHAR(50)   NOT NULL DEFAULT 'PEA' COMMENT 'Tipo de entidad (PEA, Expediente, Proyecto, etc)',
    id_expediente           INT(11)       NULL            COMMENT 'FK lógica a doc_expedientes_curriculares para instrumentos de asignatura',
    scope_type              VARCHAR(30)   NOT NULL DEFAULT 'ASIGNATURA' COMMENT 'Ámbito documental: ASIGNATURA, DOCENTE, CARRERA, INSTITUCIONAL',
    id_periodo              VARCHAR(20)   NULL            COMMENT 'Período académico SIGAFI indexado para consultas y analíticas',
    id_carrera              INT(11)       NULL            COMMENT 'Carrera SIGAFI indexada para filtros y cumplimiento CACES',
    id_asignatura           INT(11)       NULL            COMMENT 'Asignatura SIGAFI indexada (NULL en ámbito DOCENTE/CARRERA)',
    id_asignacion           INT(11)       NULL            COMMENT 'Asignación docente SIGAFI indexada',
    id_docente_propietario  VARCHAR(50)   NULL            COMMENT 'IdSigafi del docente o autoridad propietaria de la instancia',
    sequence_number         INT           NOT NULL DEFAULT 1 COMMENT 'Número secuencial en plantillas MULTIPLE (ej. Guía APE #1, #2...)',
    titulo_instancia        VARCHAR(255)  NULL            COMMENT 'Título descriptivo para el usuario',
    estado                  INT           NOT NULL DEFAULT 1 COMMENT '1=Draft, 2=Review, 3=Signed, 4=Archived, 5=Annulled',
    workflow_state          VARCHAR(40)   NOT NULL DEFAULT 'Borrador' COMMENT 'Estado granular de workflow (Borrador, EnRevision, Observado, Corregido, RevisadoCoord, RevisadoAcad, Aprobado)',
    content_version         INT           NOT NULL DEFAULT 1 COMMENT 'Versión de contenido de la instancia para trazabilidad de herencia',
    approved_at             DATETIME      NULL            COMMENT 'Fecha de aprobación/legalización definitiva',
    created_at              TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by              VARCHAR(100)  NOT NULL,
    final_pdf_path          VARCHAR(512)  NULL            COMMENT 'Ruta al PDF generado físicamente',
    file_hash               VARCHAR(100)  NULL            COMMENT 'Hash SHA-256 del PDF final',
    traceability_code       VARCHAR(100)  NULL            COMMENT 'Código impreso en el PDF para validación externa',
    data_snapshot_json      LONGTEXT      NULL            COMMENT 'Snapshot forense de los datos inyectados',
    template_config_snapshot_json LONGTEXT NULL           COMMENT 'Snapshot del JSON de bloques dinámicos en el momento de creación',
    metrics_json            LONGTEXT      NULL            COMMENT 'Resumen estandarizado de métricas numéricas para analíticas sin parsear todo el snapshot',
    is_file_purged          TINYINT(1)    NOT NULL DEFAULT 0 COMMENT 'Indica si el PDF físico fue eliminado para liberar espacio',
    purged_at               TIMESTAMP     NULL            COMMENT 'Fecha y hora de la depuración del archivo físico',
    purged_by               VARCHAR(100)  NULL            COMMENT 'Usuario o Job que ejecutó la depuración del archivo',
    INDEX idx_entity (entity_uuid),
    KEY idx_doc_inst_sistema_entity (id_sistema, entity_uuid),
    KEY idx_doc_inst_regulatory_code (regulatory_code),
    KEY idx_doc_inst_portafolio (id_sistema, id_periodo, id_carrera, template_code, workflow_state),
    KEY idx_doc_inst_expediente (id_expediente, template_code, sequence_number),
    KEY idx_doc_inst_docente (id_sistema, id_periodo, id_docente_propietario, template_code),
    KEY fk_doc_instancia_template (id_sistema, template_code),
    CONSTRAINT fk_doc_instancia_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_instancia_template FOREIGN KEY (id_sistema, template_code) REFERENCES doc_document_templates(id_sistema, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE doc_documento_observaciones (
    idObservacion       INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema          INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema',
    uuid                VARCHAR(36)   NOT NULL UNIQUE,
    instance_uuid       VARCHAR(36)   NOT NULL COMMENT 'FK a doc_documentos_instancias.uuid',
    seccion             VARCHAR(120)  NOT NULL COMMENT 'Identificador de la sección observada',
    descripcion         TEXT          NOT NULL COMMENT 'Observación disciplinar o normativa emitida por el revisor',
    estado              VARCHAR(20)   NOT NULL DEFAULT 'Pendiente' COMMENT 'Pendiente, Subsanada, Aprobada',
    id_usuario_autor    INT(11)       NULL     COMMENT 'Usuario revisor que registró la observación',
    rol_autor           VARCHAR(50)   NULL     COMMENT 'Rol curricular desde el cual se emitió la observación',
    respuesta_docente   TEXT          NULL     COMMENT 'Justificación de subsanación registrada por el autor',
    fecha_creacion      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_subsanacion   DATETIME      NULL,
    KEY idx_doc_obs_instancia (id_sistema, instance_uuid, estado),
    CONSTRAINT fk_doc_obs_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_obs_instancia FOREIGN KEY (instance_uuid) REFERENCES doc_documentos_instancias(uuid) ON DELETE CASCADE,
    CONSTRAINT fk_doc_obs_autor FOREIGN KEY (id_usuario_autor) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Observaciones disciplinarias y normativas agnósticas por instancia documental';

CREATE TABLE doc_documento_trazabilidad (
    idTrazabilidad          INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema              INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema',
    instance_uuid           VARCHAR(36)   NOT NULL COMMENT 'FK a doc_documentos_instancias.uuid',
    estado_anterior         VARCHAR(40)   NULL,
    estado_nuevo            VARCHAR(40)   NOT NULL,
    etapa_workflow          VARCHAR(60)   NULL     COMMENT 'Nombre de la etapa del workflow ejecutada',
    motivo                  TEXT          NULL,
    id_usuario              INT(11)       NULL,
    rol_usuario             VARCHAR(50)   NULL,
    hash_integridad_sha256  VARCHAR(64)   NULL,
    fecha_transicion        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_doc_traz_instancia (id_sistema, instance_uuid, fecha_transicion),
    CONSTRAINT fk_doc_traz_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_traz_instancia FOREIGN KEY (instance_uuid) REFERENCES doc_documentos_instancias(uuid) ON DELETE CASCADE,
    CONSTRAINT fk_doc_traz_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Historial inmutable de transiciones de estado para auditoría CACES de cualquier documento';

CREATE TABLE doc_documento_relaciones (
    idRelacion              INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema              INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema',
    source_instance_uuid    VARCHAR(36)   NOT NULL COMMENT 'Instancia origen/padre (ej. PEA_OFICIAL)',
    target_instance_uuid    VARCHAR(36)   NOT NULL COMMENT 'Instancia derivada/hija (ej. PLAN_ANALITICO o GUIA_APE)',
    relation_type           VARCHAR(30)   NOT NULL DEFAULT 'DERIVED_FROM' COMMENT 'DERIVED_FROM, ANNEX_OF, SUPERSEDES',
    source_content_version  INT           NOT NULL DEFAULT 1 COMMENT 'Versión de contenido del documento padre al momento de sincronizar',
    synced_at               TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at              TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_doc_rel_pair (id_sistema, source_instance_uuid, target_instance_uuid, relation_type),
    KEY idx_doc_rel_target (id_sistema, target_instance_uuid),
    CONSTRAINT fk_doc_rel_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_rel_source FOREIGN KEY (source_instance_uuid) REFERENCES doc_documentos_instancias(uuid) ON DELETE CASCADE,
    CONSTRAINT fk_doc_rel_target FOREIGN KEY (target_instance_uuid) REFERENCES doc_documentos_instancias(uuid) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Trazabilidad y herencia de datos entre instancias documentales (PEA -> Sílabo -> Guías APE)';

CREATE TABLE doc_documento_colaboradores (
    idColaborador       INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema          INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema',
    instance_uuid       VARCHAR(36)   NOT NULL COMMENT 'FK a doc_documentos_instancias.uuid',
    id_sigafi_docente   VARCHAR(50)   NOT NULL COMMENT 'Identificador SIGAFI del docente colaborador',
    rol_colaboracion    VARCHAR(30)   NOT NULL DEFAULT 'COAUTOR' COMMENT 'COAUTOR, REVISOR_INTERNO',
    estado_invitacion   VARCHAR(20)   NOT NULL DEFAULT 'Pendiente' COMMENT 'Pendiente, Aceptado, Rechazado, Revocado',
    invitado_por        INT(11)       NULL,
    fecha_invitacion    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_respuesta     DATETIME      NULL,
    UNIQUE KEY uq_doc_colab_inst_doc (id_sistema, instance_uuid, id_sigafi_docente),
    KEY idx_doc_colab_docente (id_sistema, id_sigafi_docente, estado_invitacion),
    CONSTRAINT fk_doc_colab_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_colab_instancia FOREIGN KEY (instance_uuid) REFERENCES doc_documentos_instancias(uuid) ON DELETE CASCADE,
    CONSTRAINT fk_doc_colab_invitado_por FOREIGN KEY (invitado_por) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT='Co-redacción colegiada y control de acceso CoWork agnóstico por instancia documental';

CREATE TABLE doc_user_signature_profiles (
    idPerfil                INT           AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)   NOT NULL UNIQUE,
    idUsuario               INT(11)       NOT NULL UNIQUE,
    firma_imagen_b64        MEDIUMTEXT    NULL     COMMENT 'Data URI PNG en Base64 del trazo de firma (compartido DIITRA/DOSIER)',
    iniciales               VARCHAR(10)   NULL,
    cargo                   VARCHAR(200)  NULL     COMMENT 'Cargo institucional para estampar',
    departamento            VARCHAR(200)  NULL     COMMENT 'Departamento o área del firmante',
    tipo_sello              VARCHAR(30)   NOT NULL DEFAULT 'completo' COMMENT 'Estilo del sello: completo o solo_firma',
    es_configurado          TINYINT(1)    NOT NULL DEFAULT 0,
    creado_en               TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (idUsuario) REFERENCES usuarios(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='[FIRMA] Perfiles de firma institucional por usuario';

CREATE TABLE doc_documentos_firmas (
    idFirma                 INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema              INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid                    VARCHAR(36)   NOT NULL UNIQUE COMMENT 'UUID público del registro de firma',
    documento_uuid          VARCHAR(36)   NOT NULL,
    firmante_id             VARCHAR(100)  NOT NULL COMMENT 'ID o Email del firmante (ej. c.c. o correo)',
    firmante_rol            VARCHAR(50)   NOT NULL COMMENT 'Rol del firmante en el documento (ej. Director, Autor)',
    fecha_firma             TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    tipo_firma              VARCHAR(30)   NOT NULL DEFAULT 'INSTITUCIONAL' COMMENT 'Tipo de firma aplicada (FirmaEC, DIITRA, DOSIER, INSTITUCIONAL)',
    firma_code              VARCHAR(50)   NULL UNIQUE COMMENT 'Código legible para verificación (ej: DFRM-2026-A1B2C3)',
    hmac_hash               VARCHAR(128)  NULL COMMENT 'Prueba criptográfica de autenticidad HMAC-SHA256',
    doc_hash                VARCHAR(64)   NULL COMMENT 'SHA-256 del PDF en el momento exacto de la firma',
    ip_address              VARCHAR(45)   NULL COMMENT 'IP de auditoría forense',
    user_agent              TEXT          NULL COMMENT 'Navegador de auditoría forense',
    firma_metadata          TEXT          NULL COMMENT 'Datos extraídos del certificado PAdES .p12 o JSON de la firma institucional',
    archivo_pdf_firmado     VARCHAR(512)  NULL COMMENT 'Ruta relativa al documento final firmado, o NULL si es firma digital sobre hash de datos curriculares',
    es_valida               TINYINT(1)    NOT NULL DEFAULT 1,
    revocada_en             TIMESTAMP     NULL,
    motivo_revocacion       TEXT          NULL,
    INDEX idx_doc_firma (documento_uuid),
    KEY idx_doc_firma_sistema_doc (id_sistema, documento_uuid),
    CONSTRAINT fk_doc_firma_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Motor Transversal de Firmas Digitales (Ley 67 Ecuador — Proyectos, PEA, Sílabos)';

CREATE TABLE doc_document_audit (
    id                      INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema              INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    traceability_code       VARCHAR(100)  NOT NULL UNIQUE,
    template_code           VARCHAR(100)  NOT NULL,
    template_version        INT           NOT NULL,
    project_uuid            VARCHAR(36)   NULL,
    entity_uuid             VARCHAR(36)   NULL COMMENT 'UUID de la entidad origen (Proyecto, Informe, etc)',
    generated_by            VARCHAR(255)  NOT NULL,
    generated_at            TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    was_blind_mode          TINYINT(1)    NOT NULL DEFAULT 0,
    file_name               VARCHAR(255)  NOT NULL,
    file_hash               VARCHAR(100)  NULL COMMENT 'Hash SHA-256 para verificación de integridad',
    data_snapshot_json      LONGTEXT      NULL COMMENT 'Snapshot forense de los datos inyectados (Resiliencia CACES 2026)',
    INDEX idx_entity (entity_uuid),
    KEY idx_doc_audit_sistema_entity (id_sistema, entity_uuid),
    INDEX idx_trace (traceability_code),
    CONSTRAINT fk_doc_audit_doc_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =============================================================================
-- SECCIÓN: DOSIER CoWork — Persistencia de Colaboración en Tiempo Real
-- Módulo: Motor DOSIER CoWork (Yjs + SignalR)
-- Propósito: Almacena el estado binario Yjs de cada documento colaborativo.
--            Garantiza que:
--              1. Los usuarios que se conectan tarde reciben el documento completo.
--              2. El contenido NO se pierde si el servidor se reinicia.
--              3. El historial de quién editó qué queda registrado.
-- Normativa: LOPDP Art. 26 — Registro de acceso a datos sensibles (PI).
-- =============================================================================

CREATE TABLE doc_cowork_documentos (
    idDocumento       INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema        INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid              VARCHAR(100)  NOT NULL UNIQUE COMMENT 'UUID público del documento (puede incluir sufijo de sección: {uuid}_{CAMPO})',
    entidadTipo       VARCHAR(50)   NOT NULL DEFAULT 'PEA',
    entidadUuid       VARCHAR(100)  NOT NULL        COMMENT 'UUID de la entidad a la que pertenece este documento',
    campoNombre       VARCHAR(100)  NOT NULL        COMMENT 'Campo específico del formulario: antecedentes, metodologia, etc.',
    yjsState          LONGBLOB      NULL            COMMENT 'Snapshot binario del Yjs Doc (Base64). NULL si nunca fue editado.',
    contentHtml       LONGTEXT      NULL            COMMENT 'Snapshot en HTML para el motor de PDFs',
    contentJson       LONGTEXT      NULL            COMMENT 'Snapshot en JSON para el motor de búsqueda/IA',
    version           INT           NOT NULL DEFAULT 0 COMMENT 'Contador de actualizaciones para detectar conflictos',
    creadoEn          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizadoEn     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_entidad_campo (id_sistema, entidadUuid, campoNombre),
    CONSTRAINT fk_doc_cowork_doc_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='CoWork Institucional — Estado persistente de documentos colaborativos Yjs';

-- Registro de sesiones: quién se conectó a qué documento y cuándo.
-- Cumple con LOPDP: trazabilidad de acceso a documentos con propiedad intelectual.
CREATE TABLE doc_cowork_sesiones (
    idSesion          INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema        INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    documentoUuid     VARCHAR(100)  NOT NULL        COMMENT 'UUID del documento en doc_cowork_documentos',
    usuarioUuid       VARCHAR(36)   NOT NULL        COMMENT 'UUID del usuario',
    nombreUsuario     VARCHAR(255)  NOT NULL        COMMENT 'Nombre completo del colaborador (snapshot para auditoría)',
    rolUsuario        VARCHAR(100)  NOT NULL        COMMENT 'Rol en el momento de la sesión (Investigador, Director, etc.)',
    signalrConId      VARCHAR(255)  NULL            COMMENT 'ID de conexión SignalR (para debug)',
    seccionNombre     VARCHAR(100)  NULL            COMMENT 'Nombre de la sección visitada (NULL para sesión base)',
    accion            VARCHAR(255)  NULL            COMMENT 'Acción realizada (NULL para sesión base)',
    conectadoEn       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    desconectadoEn    TIMESTAMP     NULL            COMMENT 'NULL si la sesión sigue activa',
    INDEX idx_documento (documentoUuid),
    INDEX idx_usuario   (usuarioUuid),
    KEY idx_doc_cowork_ses_sistema_doc (id_sistema, documentoUuid),
    CONSTRAINT fk_doc_cowork_ses_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='CoWork Institucional — Auditoría LOPDP de acceso a documentos colaborativos';

-- Registro de deltas binarios (Estrategia Append-Only para integridad)
CREATE TABLE doc_cowork_updates (
    idUpdate          INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema        INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    documentoUuid     VARCHAR(100)  NOT NULL,
    updateData        LONGBLOB      NOT NULL COMMENT 'Delta binario generado por Yjs',
    creadoEn          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_doc_upd (documentoUuid),
    KEY idx_doc_cowork_upd_sistema_doc (id_sistema, documentoUuid),
    CONSTRAINT fk_doc_cowork_upd_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='CoWork Institucional — Historial de cambios para sincronización en tiempo real';
-- ═══════════════════════════════════════════════════════════════════
-- DOSIER CoWork — Coordinación Team Pulse & Colaboración
-- ═══════════════════════════════════════════════════════════════════

-- Metadatos de Secciones (Estado y Progreso)
CREATE TABLE doc_documentos_secciones_metadata (
    idMetadata          INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema          INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    instanceUuid        VARCHAR(100)  NOT NULL COMMENT 'UUID de la instancia del documento',
    sectionName         VARCHAR(100)  NOT NULL COMMENT 'Nombre de la sección (ej: resumen, metodologia)',
    status              VARCHAR(50)   NOT NULL DEFAULT 'Borrador' COMMENT 'Borrador, Revisión, Aprobado',
    lastUserUuid        VARCHAR(36)   NULL,
    lastUserName        VARCHAR(255)  NULL,
    actualizadoEn       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE INDEX idx_instance_section (instanceUuid, sectionName),
    KEY idx_doc_sec_meta_sistema_inst (id_sistema, instanceUuid),
    CONSTRAINT fk_doc_sec_meta_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Gestión de estados por sección para coordinación Team Pulse';

-- Comentarios Colaborativos (Hilos de Discusión)
CREATE TABLE doc_collaboration_comments (
    idComment           INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema          INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    instanceUuid        VARCHAR(100)  NOT NULL,
    userUuid            VARCHAR(36)   NOT NULL,
    userName            VARCHAR(255)  NOT NULL,
    content             TEXT          NOT NULL,
    parentId            INT           NULL COMMENT 'Para hilos de conversación',
    lecturas            JSON          NULL COMMENT 'Registro de confirmaciones de lectura en tiempo real (visto)',
    creadoEn            TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_instance (instanceUuid),
    KEY idx_doc_collab_sistema_inst (id_sistema, instanceUuid),
    CONSTRAINT fk_doc_collab_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_comment_parent FOREIGN KEY (parentId) REFERENCES doc_collaboration_comments(idComment) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Hilos de discusión real-time dentro de los documentos';

-- =============================================================================
-- SECCIÓN: MOTOR DE CORREOS PERSONALIZADO (DOSIER)
-- =============================================================================

CREATE TABLE doc_email_templates (
    idEmailTemplate INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema      INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid            VARCHAR(36)   NOT NULL UNIQUE,
    codigo          VARCHAR(100)  NOT NULL COMMENT 'Código único del template por sistema',
    nombre          VARCHAR(255)  NOT NULL,
    categoria       VARCHAR(100)  NULL DEFAULT 'GENERAL' COMMENT 'Categoría funcional de correo (ej. GENERAL, CARRERA, EVALUACION, RECORDATORIO)',
    idCarrera       INT(11)       NULL COMMENT 'Carrera asociada si la plantilla pertenece a una carrera específica',
    descripcion     TEXT          NULL,
    asunto          VARCHAR(255)  NOT NULL,
    cuerpoHtml      LONGTEXT      NOT NULL,
    activo          TINYINT(1)    NOT NULL DEFAULT 1,
    fechaCreado     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaActualizado TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_doc_email_tpl_sistema_codigo (id_sistema, codigo),
    KEY idx_doc_email_tpl_cat_carrera (id_sistema, categoria, idCarrera),
    CONSTRAINT fk_doc_email_tpl_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_email_tpl_carrera FOREIGN KEY (idCarrera) REFERENCES carreras(idCarrera) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE doc_email_grupos (
    idGrupo          INT          AUTO_INCREMENT PRIMARY KEY,
    id_sistema       INT(11)      NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid             VARCHAR(36)  NOT NULL UNIQUE,
    nombre           VARCHAR(150) NOT NULL,
    descripcion      VARCHAR(500) NULL,
    idCarrera        INT(11)      NULL COMMENT 'Carrera asociada al grupo si aplica',
    soloElegibles    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Si es 1, al enviar solo incluye miembros marcados como elegibles',
    miembrosJson     JSON         NULL COMMENT 'Lista JSON de idUsuario miembros del grupo (ej. [101, 102])',
    activo           TINYINT(1)   NOT NULL DEFAULT 1,
    creadoPor        INT(11)      NULL,
    fechaCreado      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaActualizado TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_doc_email_grp_sistema_carrera (id_sistema, idCarrera, activo),
    CONSTRAINT fk_doc_email_grp_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_email_grp_carrera FOREIGN KEY (idCarrera) REFERENCES carreras(idCarrera) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Grupos personalizados multi-sistema de personas para segmentación y envíos';

CREATE TABLE doc_email_historial (
    idEmailHistorial INT          AUTO_INCREMENT PRIMARY KEY,
    id_sistema       INT(11)      NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid             VARCHAR(36)  NOT NULL UNIQUE,
    destinatario     VARCHAR(255) NOT NULL COMMENT 'Correo electrónico destino',
    idUsuarioDestinatario INT(11) NULL COMMENT 'Vínculo al usuario en la tabla usuarios si aplica',
    asunto           VARCHAR(255) NOT NULL,
    cuerpo           LONGTEXT     NOT NULL,
    estado           ENUM('Pendiente', 'Enviado', 'Fallido', 'Rebotado') NOT NULL DEFAULT 'Pendiente',
    errorMensaje     TEXT         NULL,
    fechaEnvio       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    adjuntosJson     JSON         NULL COMMENT 'JSON array con metadatos de archivos adjuntos',
    metadataJson     JSON         NULL COMMENT 'JSON con metadatos del sistema (proyecto_uuid, etc)',
    KEY idx_doc_email_hist_sistema_estado (id_sistema, estado, fechaEnvio),
    CONSTRAINT fk_doc_email_hist_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    FOREIGN KEY (idUsuarioDestinatario) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TRIGGER trg_doc_email_tpl_uuid BEFORE INSERT ON doc_email_templates FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

CREATE TRIGGER trg_doc_email_grp_uuid BEFORE INSERT ON doc_email_grupos FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

CREATE TRIGGER trg_doc_email_hist_uuid BEFORE INSERT ON doc_email_historial FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- =============================================================================
-- SEMILLAS: MOTOR DE CORREOS INSTITUCIONAL (DOSIER — GESTIÓN CURRICULAR)
-- =============================================================================

INSERT IGNORE INTO doc_email_templates (id_sistema, uuid, codigo, nombre, descripcion, asunto, cuerpoHtml, activo) VALUES
(
    @id_sistema_dosier,
    UUID(),
    'COMUNICADO_CURRICULAR',
    'Comunicado Curricular General',
    'Comunicado institucional dirigido a docentes, coordinadores o carreras sobre lineamientos curriculares del ISTPET.',
    'DOSIER — Comunicado de Gestión Curricular',
    '<p>Estimado/a <strong>[[destinatario_nombre]]</strong>,</p>
<p>Le remitimos el presente comunicado oficial desde la Gestión Curricular del <strong>[[institucion_nombre]]</strong> correspondiente al período académico vigente.</p>
<p>[[mensaje_adicional]]</p>
<p>Para consultar sus asignaturas y documentos curriculares activos, ingrese a la plataforma institucional.</p>',
    1
),
(
    @id_sistema_dosier,
    UUID(),
    'PEA_RECORDATORIO_ELABORACION',
    'Recordatorio de Elaboración / Entrega de PEA',
    'Recuerda al docente titular o colaborador la elaboración y envío a revisión del Programa de Estudio de la Asignatura (PEA).',
    'Recordatorio: Elaboración de PEA — [[pea_asignatura]] ([[pea_periodo]])',
    '<p>Le recordamos que el Programa de Estudio de la Asignatura (PEA) correspondiente a <strong>[[pea_asignatura]]</strong> de la carrera <strong>[[pea_carrera]]</strong> (período <strong>[[pea_periodo]]</strong>) se encuentra actualmente en estado <strong>[[pea_estado]]</strong>.</p>
<p>Por favor, ingrese al espacio de trabajo colaborativo de DOSIER para completar las secciones pendientes, verificar el cuadre horario RRA ([[pea_horas_totales]] horas / [[pea_creditos]] créditos) y remitir el instrumento a revisión antes del <strong>[[fecha_limite]]</strong>.</p>
<p>[[mensaje_adicional]]</p>',
    1
),
(
    @id_sistema_dosier,
    UUID(),
    'PEA_OBSERVACIONES_SUBSANACION',
    'Observaciones Curriculares en PEA',
    'Notifica al docente que el PEA fue devuelto con observaciones disciplinarias o metodológicas para subsanación.',
    'Acción requerida: Observaciones en PEA de [[pea_asignatura]]',
    '<p>Le informamos que durante la revisión técnica del PEA de la asignatura <strong>[[pea_asignatura]]</strong> (carrera <strong>[[pea_carrera]]</strong>, período <strong>[[pea_periodo]]</strong>), se han registrado observaciones que requieren su atención y subsanación.</p>
<p><strong>Resumen de observaciones:</strong> [[observacion_resumen]]</p>
<p>Por favor, acceda al editor del PEA en DOSIER para revisar el detalle por sección, efectuar los ajustes correspondientes y reenviar el documento a revisión.</p>
<p>[[mensaje_adicional]]</p>',
    1
),
(
    @id_sistema_dosier,
    UUID(),
    'PEA_SOLICITUD_AVAL',
    'Solicitud de Revisión y Aval Curricular',
    'Notifica a Coordinación de Carrera, Coordinación Académica o Vicerrectorado que un PEA está listo para revisión y emisión de aval.',
    'Revisión requerida: PEA de [[pea_asignatura]] — [[pea_carrera]]',
    '<p>El Programa de Estudio de la Asignatura (PEA) de <strong>[[pea_asignatura]]</strong>, elaborado por <strong>[[pea_docente]]</strong> para la carrera <strong>[[pea_carrera]]</strong> (período <strong>[[pea_periodo]]</strong>), se encuentra en estado <strong>[[pea_estado]]</strong> y listo para su revisión y emisión de aval institucional.</p>
<p>Ingrese a la bandeja de supervisión curricular de DOSIER para verificar la consistencia normativa CACES/CES y registrar su dictamen o firma electrónica.</p>
<p>[[mensaje_adicional]]</p>',
    1
),
(
    @id_sistema_dosier,
    UUID(),
    'PEA_APROBACION_OFICIAL',
    'Aprobación y Legalización Oficial de PEA',
    'Confirma al docente y autoridades la legalización definitiva del PEA con firma electrónica y código QR CACES.',
    'PEA Aprobado Oficialmente — [[pea_asignatura]] ([[pea_periodo]])',
    '<p>Nos complace informarle que el Programa de Estudio de la Asignatura (PEA) de <strong>[[pea_asignatura]]</strong> (carrera <strong>[[pea_carrera]]</strong>, período <strong>[[pea_periodo]]</strong>) ha completado satisfactoriamente todas las etapas de revisión y cuenta con la <strong>Aprobación Oficial del Vicerrectorado Académico</strong>.</p>
<p>El documento legalizado con sellos criptográficos y código QR de verificación CACES ya se encuentra disponible para consulta y descarga en su portafolio docente de DOSIER.</p>
<p>[[mensaje_adicional]]</p>',
    1
),
(
    @id_sistema_dosier,
    UUID(),
    'PERIODO_APERTURA_DISTRIBUTIVO',
    'Apertura de Período Académico y Elaboración de PEAs',
    'Anuncia la apertura de un nuevo período académico e invita a los docentes a iniciar la planificación curricular en DOSIER.',
    'Apertura de Período Académico [[periodo_nombre]] — Planificación PEA',
    '<p>Le informamos que se ha habilitado la gestión curricular del período académico <strong>[[periodo_nombre]]</strong> (código <strong>[[periodo_codigo]]</strong>), vigente desde el <strong>[[periodo_fecha_inicio]]</strong> hasta el <strong>[[periodo_fecha_fin]]</strong>.</p>
<p>Los docentes con carga horaria asignada en SIGAFI ya pueden ingresar a DOSIER para elaborar o actualizar los Programas de Estudio de la Asignatura (PEA) correspondientes a sus cátedras.</p>
<p>[[mensaje_adicional]]</p>',
    1
),
(
    @id_sistema_dosier,
    UUID(),
    'CALENDARIO_ALERTA_EVENTO',
    'Alerta de Hito Normativo y Calendario Curricular',
    'Plantilla automática utilizada por el cron de Calendario CACES para alertar fechas límite normativas e institucionales.',
    'Recordatorio Curricular: [[titulo_evento]] (en [[dias_restantes]] día/s)',
    '<p>Le recordamos que se aproxima el siguiente hito registrado en el calendario curricular e institucional de DOSIER:</p>
<p><strong>Evento:</strong> [[titulo_evento]]<br/>
<strong>Fecha programada:</strong> [[fecha_evento]] (faltan <strong>[[dias_restantes]]</strong> día/s)</p>
<p>[[descripcion_evento]]</p>
<p>Ingrese a la plataforma DOSIER para consultar el detalle completo y cumplir oportunamente con el cronograma institucional.</p>',
    1
);

-- #############################################################################
-- MÓDULO: CALENDARIO INTEGRADO DOSIER
-- #############################################################################
-- Arquitectura: Semi-acoplada. Esta sección añade SOLO la tabla de hitos
-- normativos editables (fuente de datos propia del calendario).
-- El resto de eventos se agregan dinámicamente a través de la vista
-- v_calendario_eventos, que consolida las fuentes ya existentes en el
-- esquema (convocatorias, proyectos, informes de avance, peer reviews).
--
-- ADAPTABILIDAD CACES: Cuando el CACES actualiza plazos o ventanas
-- de autoevaluación, el Admin solo hace INSERT/UPDATE en
-- doc_calendario_eventos_normativos desde /parametros-normativos.
-- No se requiere redespliegue del backend.
-- #############################################################################

CREATE TABLE doc_calendario_eventos_normativos (
    idEvento          INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema        INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid              VARCHAR(36)   NOT NULL UNIQUE,
    titulo            VARCHAR(255)  NOT NULL  COMMENT 'Nombre visible del evento (ej: Plazo subida SIIES)',
    descripcion       TEXT          NULL      COMMENT 'Detalle informativo para el usuario',
    -- Tipo de evento flexible: Normativo, Academico, Institucional, Feriado, Personal, Reunion, etc.
    tipoEvento        VARCHAR(50)   NOT NULL DEFAULT 'Normativo',
    -- Fechas del evento
    fechaInicio       DATE          NULL,
    fechaFin          DATE          NULL      COMMENT 'NULL si es evento de un solo día',
    esTodoElDia       TINYINT(1)    NOT NULL DEFAULT 1,
    -- RECURRENCIA ANUAL
    recurrenciaAnual  TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '1 = el evento se repite cada año en la misma fecha',
    recurrenciaHasta  DATE          NULL     COMMENT 'Año hasta el que se repite (NULL = indefinidamente)',
    -- Visibilidad y Privacidad (Organización Profesional)
    rolesVisibles     VARCHAR(255)  NULL      COMMENT 'Roles que pueden ver este evento. NULL = todos.',
    idCarrera         INT(11)       NULL      COMMENT 'NULL = institucional/personal, valor = compartido para toda esa carrera',
    idEventoPadre     INT           NULL      COMMENT 'FK recursiva a evento superior para planificación en cascada (Coord. Académica -> Coord. Carrera -> Docentes)',
    idPeriodo         VARCHAR(50)   NULL      COMMENT 'Código de período académico (ej: ABR2026) cuando aplica',
    codigoPlantilla   VARCHAR(100)  NULL      COMMENT 'Código opcional de doc_document_templates (ej: PEA_OFICIAL, PLAN_ANALITICO); NULL si es actividad general',
    alcance           VARCHAR(20)   NOT NULL DEFAULT 'INSTITUTO' COMMENT 'INSTITUTO | COORDINACION | CARRERA | DOCENTE',
    destinatariosJson JSON          NULL      COMMENT 'Destinatarios granulares (carreras o docentes) en formato JSON para planificación en cascada',
    esPrivado         TINYINT(1)    NOT NULL DEFAULT 1  COMMENT '1 = privado del creador, 0 = visible/compartido para otros',
    prioridad         VARCHAR(15)   NOT NULL DEFAULT 'Media' COMMENT 'Baja, Media, Alta',
    estado            VARCHAR(20)   NOT NULL DEFAULT 'Pendiente' COMMENT 'Pendiente, EnProgreso, Completado, Cancelado',
    -- Referencia a módulo del sistema
    moduloOrigen      VARCHAR(50)   NULL      COMMENT 'Módulo al que aplica: CONVOCATORIAS, PROYECTOS, SIIES, PERSONAL, etc.',
    urlAccion         VARCHAR(255)  NULL      COMMENT 'Ruta interna del sistema (ej: /convocatorias)',
    colorHex          VARCHAR(7)    NULL DEFAULT '#6B7280' COMMENT 'Color personalizado del evento en el calendario',
    -- ALERTAS AUTOMÁTICAS por email
    alertaDias        INT           NULL DEFAULT 7 COMMENT 'Días antes del evento para enviar alerta. NULL = sin alerta.',
    -- Trazabilidad
    activo            TINYINT(1)    NOT NULL DEFAULT 1,
    creadoPor         INT(11)       NULL,
    fechaRegistro     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaModificacion TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    -- Notas adhesivas / Bandeja Inbox personal (compartido Dosier/DIITRA)
    notaDetalle       TEXT          NULL      COMMENT 'Contenido libre para notas adhesivas del usuario (Inbox)',
    ordenBandeja      INT           NULL      COMMENT 'Orden personalizado de la nota en la bandeja Inbox',
    KEY idx_doc_cal_norm_sistema_fechas (id_sistema, fechaInicio, fechaFin),
    CONSTRAINT fk_doc_cal_norm_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_cal_norm_padre FOREIGN KEY (idEventoPadre) REFERENCES doc_calendario_eventos_normativos(idEvento) ON DELETE SET NULL,
    FOREIGN KEY (creadoPor) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT 'Hitos normativos y académicos editables por el Admin sin redespliegue';

-- =============================================================================
-- TRAZABILIDAD DE ALERTAS: Evita alertas duplicadas del job diario
-- =============================================================================
-- Cada vez que el cron envía una alerta, registra aquí.
-- El job verifica esta tabla antes de enviar para no duplicar correos.
CREATE TABLE doc_calendario_alertas_enviadas (
    idAlerta          INT           AUTO_INCREMENT PRIMARY KEY,
    id_sistema        INT(11)       NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    -- Referencia al evento origen (normativo o dinámico)
    idEventoCalendario VARCHAR(50)  NOT NULL COMMENT 'ID compuesto del evento (ej: NORM-3, INF-12, PROY-FIN-5)',
    idUsuario         INT(11)       NOT NULL COMMENT 'Usuario al que se envió la alerta',
    fechaEvento       DATE          NOT NULL COMMENT 'Fecha del evento para el que se alertó',
    fechaEnvio        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_alerta (id_sistema, idEventoCalendario, idUsuario, fechaEvento),
    CONSTRAINT fk_doc_cal_alerta_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    FOREIGN KEY (idUsuario) REFERENCES usuarios(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COMMENT 'Trazabilidad del cron de alertas — evita correos duplicados';

CREATE TRIGGER trg_doc_cal_norm_uuid
BEFORE INSERT ON doc_calendario_eventos_normativos FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- =============================================================================
-- SEMILLAS: Eventos Normativos CACES (referencia inicial ISTPET)
-- Actualizar desde /calendario cuando el CACES publique cambios.
-- =============================================================================

DELETE FROM doc_calendario_eventos_normativos WHERE id_sistema = @id_sistema_dosier;

INSERT INTO doc_calendario_eventos_normativos
    (id_sistema, uuid, titulo, descripcion, tipoEvento, fechaInicio, fechaFin, esTodoElDia,
     rolesVisibles, alcance, esPrivado, moduloOrigen, urlAccion, colorHex, alertaDias, activo)
VALUES
(
    @id_sistema_dosier,
    UUID(),
    'Ventana de Autoevaluación Institucional CACES',
    'Período en que el ISTPET consolida los PEA aprobados y evidencias curriculares para el proceso de acreditación CACES.',
    'Normativo', '2026-09-01', '2026-09-30', 1,
    NULL, 'INSTITUTO', 0, 'PEA', '/dashboard', '#1E3A8A', 14, 1
),
(
    @id_sistema_dosier,
    UUID(),
    'Evaluación Externa CACES — Visita de Pares',
    'Período de verificación de pares evaluadores del CACES. Todos los PEA deben contar con firmas digitales y código QR vigentes en DOSIER.',
    'Normativo', '2026-11-01', '2026-11-15', 1,
    NULL, 'INSTITUTO', 0, 'PEA', '/dashboard', '#7C3AED', 30, 1
);

-- Índices para rendimiento del módulo de calendario
CREATE INDEX idx_cal_norm_fechas    ON doc_calendario_eventos_normativos(fechaInicio, fechaFin);
CREATE INDEX idx_cal_norm_tipo      ON doc_calendario_eventos_normativos(tipoEvento, activo);
CREATE INDEX idx_cal_norm_carrera   ON doc_calendario_eventos_normativos(idCarrera, activo);
CREATE INDEX idx_cal_norm_padre     ON doc_calendario_eventos_normativos(idEventoPadre, activo);
CREATE INDEX idx_cal_norm_plantilla ON doc_calendario_eventos_normativos(codigoPlantilla, idPeriodo, activo);
CREATE INDEX idx_cal_norm_alcance   ON doc_calendario_eventos_normativos(alcance, activo);

-- =============================================================================
-- SECCIÓN: SOPORTE, FEEDBACK E INCIDENCIAS DEL SISTEMA
-- =============================================================================

CREATE TABLE doc_feedback_reportes (
    idFeedback            INT(11) NOT NULL AUTO_INCREMENT,
    id_sistema            INT(11) NOT NULL DEFAULT 9 COMMENT 'FK a rbac_sistema (9=dosier, 10=diitra)',
    uuid                  VARCHAR(36) NOT NULL,
    idUsuario             INT(11) DEFAULT NULL,
    cedula                VARCHAR(20) DEFAULT NULL,
    nombreUsuario         VARCHAR(255) NOT NULL,
    rolUsuario            VARCHAR(50) NOT NULL,
    tipo                  VARCHAR(30) NOT NULL DEFAULT 'SUGERENCIA', -- SUGERENCIA | ERROR | DUDA
    titulo                VARCHAR(200) NOT NULL,
    descripcion           TEXT NOT NULL,
    rutaOrigen            VARCHAR(255) DEFAULT NULL,
    archivosAdjuntosJson  JSON DEFAULT NULL,
    conversacionJson      JSON DEFAULT NULL,
    estado                VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE', -- PENDIENTE | EN_REVISION | ATENDIDO | DESCARTADO
    observacionAdmin      TEXT DEFAULT NULL,
    fechaCreacion         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaActualizacion    TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (idFeedback),
    UNIQUE KEY uq_doc_feedback_uuid (uuid),
    KEY idx_doc_feedback_usuario (idUsuario),
    KEY idx_doc_feedback_tipo (tipo),
    KEY idx_doc_feedback_estado (estado),
    KEY idx_doc_feedback_sistema_estado (id_sistema, estado),
    CONSTRAINT fk_doc_feedback_sistema FOREIGN KEY (id_sistema) REFERENCES rbac_sistema(idSistema),
    CONSTRAINT fk_doc_feedback_usuario FOREIGN KEY (idUsuario) REFERENCES usuarios(idUsuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='[SISTEMA] Buzón de Incidencias, Reportes y Sugerencias';

CREATE TRIGGER trg_doc_feedback_uuid
BEFORE INSERT ON doc_feedback_reportes FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());



-- Reactivación final de integridad referencial y modo seguro
SET SQL_SAFE_UPDATES = 1;
SET FOREIGN_KEY_CHECKS = 1;




