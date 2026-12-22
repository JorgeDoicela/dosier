-- =============================================================================
-- DOSIER: GOBERNANZA Y ANTECEDENTES CURRICULARES INSTITUCIONALES
-- 1. Perfiles de Egreso y Resultados de Aprendizaje del Perfil (RDA Carrera)
-- 2. Expedientes Curriculares Oficiales (Contenedor Maestro por Asignación)
-- 3. Autoridades y Coordinadores Curriculares por Período
-- Base de datos: sigafi_es | Motor: MySQL 8.0+ / MariaDB 10.5+ | Prefijo: 'doc_'
-- =============================================================================

USE sigafi_es;

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

-- -----------------------------------------------------------------------------
-- LIMPIEZA PREVIA DE TABLAS DE GOBERNANZA
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_doc_perfiles_egreso_uuid;
DROP TRIGGER IF EXISTS trg_doc_perfil_egreso_res_uuid;
DROP TRIGGER IF EXISTS trg_doc_expedientes_curriculares_uuid;
DROP TRIGGER IF EXISTS trg_doc_autoridades_curriculares_uuid;

DROP TABLE IF EXISTS
    doc_autoridades_curriculares,
    doc_asignatura_resultado_perfil,
    doc_perfil_egreso_resultados,
    doc_perfiles_egreso,
    doc_expedientes_curriculares;

-- =============================================================================
-- 1. CAPA DE DISEÑO CURRICULAR DE CARRERAS Y PERFILES DE EGRESO
-- =============================================================================

-- Perfil de egreso oficial de la carrera
CREATE TABLE doc_perfiles_egreso (
    idPerfilEgreso          INT             AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)     NOT NULL UNIQUE,
    idCarrera               INT(11)         NOT NULL,
    idMalla                 INT(11)         NOT NULL,
    descripcionGeneral      TEXT            NOT NULL,
    activo                  TINYINT(1)      NOT NULL DEFAULT 1,
    fechaRegistro           TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    INDEX idx_perfil_carrera_malla (idCarrera, idMalla),
    FOREIGN KEY (idCarrera) REFERENCES carreras(idCarrera) ON DELETE RESTRICT,
    FOREIGN KEY (idMalla) REFERENCES mallas(idMalla) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Perfil de egreso institucional formal por carrera y malla';

CREATE TRIGGER trg_doc_perfiles_egreso_uuid BEFORE INSERT ON doc_perfiles_egreso FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- Resultados de Aprendizaje del Perfil de Egreso (RDA Carrera - Administrados centralmente)
CREATE TABLE doc_perfil_egreso_resultados (
    idResultadoPerfil       INT             AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)     NOT NULL UNIQUE,
    idPerfilEgreso          INT             NOT NULL,
    codigo                  VARCHAR(50)     NOT NULL COMMENT 'Ej: RDA-SOF-01',
    descripcion             TEXT            NOT NULL,
    orden                   INT             NOT NULL DEFAULT 1,
    
    INDEX idx_res_perfil (idPerfilEgreso),
    FOREIGN KEY (idPerfilEgreso) REFERENCES doc_perfiles_egreso(idPerfilEgreso) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Resultados de aprendizaje del perfil de egreso (RDA oficiales de carrera)';

CREATE TRIGGER trg_doc_perfil_egreso_res_uuid BEFORE INSERT ON doc_perfil_egreso_resultados FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- =============================================================================
-- 4. CAPA DE GESTIÓN: EL EXPEDIENTE CURRICULAR INSTITUCIONAL
-- =============================================================================

CREATE TABLE doc_expedientes_curriculares (
    idExpediente            INT             AUTO_INCREMENT PRIMARY KEY,
    uuid                    VARCHAR(36)     NOT NULL UNIQUE,
    codigoExpediente        VARCHAR(100)    NULL COMMENT 'Ej: EXP-2025-SOF-P01-PROG1',
    idAsignacion            INT(11)         NULL COMMENT 'Origen oficial desde asignaciones_profesores SIGAFI',
    idPeriodo               CHAR(7) CHARACTER SET latin1 NOT NULL,
    idCarrera               INT(11)         NOT NULL,
    idMalla                 INT(11)         NULL,
    idDetalleMalla          INT(11)         NULL,
    idAsignatura            INT(11)         NOT NULL,
    idNivel                 INT(11)         NULL,
    idModalidad             INT(11)         NULL,
    idSeccion               INT(11)         NULL,
    paralelo                VARCHAR(20)     NULL,
    idDocenteResponsable    VARCHAR(20)     NULL,
    idPerfilEgreso          INT             NULL,
    estadoGeneral           ENUM('Abierto', 'EnRevision', 'Aprobado', 'Cerrado') NOT NULL DEFAULT 'Abierto',
    snapshotCurricularJson  JSON            NULL COMMENT 'Snapshot oficial congelado con contexto académico',
    sala_colaborativa_activa TINYINT(1)     NOT NULL DEFAULT 0 COMMENT 'Indica si la sala curricular de la carrera está abierta para trabajo colaborativo en tiempo real',
    sala_sesion_metadata_json JSON          NULL COMMENT 'Acuerdos colegiados y metadatos de sesión de la sala',
    fechaApertura           TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fechaCierre             DATETIME        NULL,
    activo                  TINYINT(1)      NOT NULL DEFAULT 1,
    
    INDEX idx_exp_periodo_asig (idPeriodo, idAsignatura),
    INDEX idx_exp_asignacion (idAsignacion),
    FOREIGN KEY (idCarrera) REFERENCES carreras(idCarrera) ON DELETE RESTRICT,
    FOREIGN KEY (idAsignatura) REFERENCES asignaturas(idAsignatura) ON DELETE RESTRICT,
    FOREIGN KEY (idPeriodo) REFERENCES periodos(idPeriodo) ON DELETE RESTRICT,
    FOREIGN KEY (idPerfilEgreso) REFERENCES doc_perfiles_egreso(idPerfilEgreso) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Expediente Curricular Maestro: Agrupador oficial de PEA, Sílabo y Guías';

CREATE TRIGGER trg_doc_expedientes_curriculares_uuid BEFORE INSERT ON doc_expedientes_curriculares FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- =============================================================================
-- 3. SEMILLAS BASE: PERFIL DE EGRESO Y RDAs
-- =============================================================================

-- Semilla de Perfil de Egreso y RDA para Tecnología Superior en Desarrollo de Software (Carrera 9, Malla 23)
-- Inserción condicionada a la existencia de Carrera 9 y Malla 23 en SIGAFI para evitar FKs huérfanas en producción.
INSERT INTO doc_perfiles_egreso (idPerfilEgreso, uuid, idCarrera, idMalla, descripcionGeneral, activo)
SELECT
    1,
    UUID(),
    9,
    23,
    'El Tecnólogo Superior en Desarrollo de Software del ISTPET diseña, codifica, prueba, despliega y mantiene soluciones informáticas robustas y escalables, aplicando estándares de ingeniería de software, arquitecturas modulares, seguridad de la información, bases de datos relacionales y no relacionales, e interfaces centradas en la experiencia de usuario (UX/UI), contribuyendo a la transformación digital y productiva del país.',
    1
FROM DUAL
WHERE EXISTS (SELECT 1 FROM carreras WHERE idCarrera = 9)
  AND EXISTS (SELECT 1 FROM mallas WHERE idMalla = 23)
ON DUPLICATE KEY UPDATE descripcionGeneral = VALUES(descripcionGeneral);

INSERT INTO doc_perfil_egreso_resultados (idResultadoPerfil, uuid, idPerfilEgreso, codigo, descripcion, orden)
SELECT r.idResultadoPerfil, UUID(), r.idPerfilEgreso, r.codigo, r.descripcion, r.orden
FROM (
    SELECT 1 AS idResultadoPerfil, 1 AS idPerfilEgreso, 'RDA-SOF-01' AS codigo, 'Diseñar e implementar algoritmos y estructuras de datos eficientes mediante buenas prácticas de codificación en lenguajes de programación modernos.' AS descripcion, 1 AS orden
    UNION ALL SELECT 2, 1, 'RDA-SOF-02', 'Modelar, normalizar, optimizar y gestionar bases de datos relacionales y no relacionales garantizando integridad, concurrencia y seguridad.', 2
    UNION ALL SELECT 3, 1, 'RDA-SOF-03', 'Construir aplicaciones web y móviles escalables aplicando arquitecturas limpias, consumo e integración de APIs REST y patrones de diseño.', 3
    UNION ALL SELECT 4, 1, 'RDA-SOF-04', 'Aplicar pruebas de software unitarias, de integración y rendimiento bajo metodologías ágiles y aseguramiento de la calidad (QA).', 4
    UNION ALL SELECT 5, 1, 'RDA-SOF-05', 'Desplegar y mantener sistemas de software en entornos productivos empleando control de versiones, integración continua y buenas prácticas DevOps.', 5
) r
WHERE EXISTS (SELECT 1 FROM doc_perfiles_egreso WHERE idPerfilEgreso = 1)
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

-- =============================================================================
-- 6. CAPA DE DESIGNACIONES Y AUTORIDADES CURRICULARES INSTITUCIONALES
-- =============================================================================

CREATE TABLE IF NOT EXISTS doc_autoridades_curriculares (
    idAutoridad         INT AUTO_INCREMENT PRIMARY KEY,
    uuid                VARCHAR(36) NOT NULL UNIQUE,
    idSigafi            VARCHAR(20) NOT NULL COMMENT 'Cédula del docente o funcionario institucional',
    nombreCompleto      VARCHAR(255) NOT NULL,
    cargoCurricular     ENUM('RECTOR', 'VICERRECTOR', 'COORD_ACADEMICO', 'COORD_CARRERA') NOT NULL,
    idCarrera           INT(11) NULL COMMENT 'Solo para COORD_CARRERA (FK carreras)',
    idPeriodo           CHAR(7) CHARACTER SET latin1 COLLATE latin1_swedish_ci NULL COMMENT 'Período académico SIGAFI (NULL = designación base general)',
    esActivo            TINYINT(1) NOT NULL DEFAULT 1,
    fechaDesignacion    DATE NOT NULL,
    fechaRegistro       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    INDEX idx_aut_sigafi (idSigafi, esActivo),
    INDEX idx_aut_cargo (cargoCurricular, esActivo),
    INDEX idx_aut_carrera (idCarrera),
    INDEX idx_aut_periodo_cargo (idPeriodo, cargoCurricular, esActivo),
    INDEX idx_aut_periodo_carrera (idPeriodo, idCarrera, esActivo),
    FOREIGN KEY (idCarrera) REFERENCES carreras(idCarrera) ON DELETE RESTRICT,
    CONSTRAINT fk_aut_periodo FOREIGN KEY (idPeriodo) REFERENCES periodos(idPeriodo) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Designaciones oficiales de autoridades y coordinadores curriculares';

CREATE TRIGGER trg_doc_autoridades_curriculares_uuid BEFORE INSERT ON doc_autoridades_curriculares FOR EACH ROW
SET NEW.uuid = IFNULL(NULLIF(NEW.uuid, ''), UUID());

-- Semillas de autoridades curriculares institucionales (ISTPET)
-- Resuelve OCT2026 solo si existe en SIGAFI periodos; caso contrario guarda NULL (designación base general)
-- y filtra idCarrera contra carreras existentes para evitar FKs huérfanas en producción.
SET @id_periodo_aut_seed := (SELECT idPeriodo FROM periodos WHERE idPeriodo = 'OCT2026' LIMIT 1);

INSERT INTO doc_autoridades_curriculares (uuid, idSigafi, nombreCompleto, cargoCurricular, idCarrera, idPeriodo, esActivo, fechaDesignacion)
SELECT UUID(), a.idSigafi, a.nombreCompleto, a.cargoCurricular, a.idCarrera, @id_periodo_aut_seed, 1, '2024-01-01'
FROM (
    SELECT '1802707511' AS idSigafi, 'FREDDY PATRICIO BAÑO NARANJO' AS nombreCompleto, 'VICERRECTOR' AS cargoCurricular, NULL AS idCarrera
    UNION ALL SELECT '1720004793', 'CHRISTIAN GIOVANNY CASTRO HERRERA', 'COORD_ACADEMICO', NULL
    UNION ALL SELECT '1720000004', 'DAVID ALEJANDRO GUAMAN PEREZ', 'COORD_CARRERA', 1
    UNION ALL SELECT '1721465431', 'WILMER PATRICIO TOAPANTA TOCTAGUANO', 'COORD_CARRERA', 7
    UNION ALL SELECT '1709890626', 'WILFRIDO AMILCAR TRUJILLO QUINTO', 'COORD_CARRERA', 9
    UNION ALL SELECT '1717774861', 'RAMIRO ALEXANDER CAMACHO CEVALLOS', 'COORD_CARRERA', 10
    UNION ALL SELECT '1726546763', 'DANIELA ESTEFANIA GUILLEN ARAUZ', 'COORD_CARRERA', 12
    UNION ALL SELECT '1716750268', 'ANDREA FABIOLA ACOSTA BELTRAN', 'COORD_CARRERA', 13
    UNION ALL SELECT '1720114600', 'JULIO ESTEBAN ROBALINO COLCHA', 'COORD_CARRERA', 14
    UNION ALL SELECT '1719322149', 'DIANA MAGALY SALDAÑA OBANDO', 'COORD_CARRERA', 15
    UNION ALL SELECT '0503640997', 'CARMEN NASHALI GALARZA VASQUEZ', 'COORD_CARRERA', 16
    UNION ALL SELECT '1722380969', 'CHRISTIAN ALEXANDER FLORES ALVEAR', 'COORD_CARRERA', 17
    UNION ALL SELECT '1717591307', 'OLGA MERIDA ALVEAR PRADO', 'COORD_CARRERA', 18
    UNION ALL SELECT '1723151781', 'DANIEL ISMAEL DURAN CALDERON', 'COORD_CARRERA', 19
    UNION ALL SELECT '0802362574', 'CRISTHIAN ALEX VALENCIA ASTUDILLO', 'COORD_CARRERA', 20
    UNION ALL SELECT '0604114280', 'EDISON ALBERTO AGREDA CUENCA', 'COORD_CARRERA', 21
) a
WHERE a.idCarrera IS NULL
   OR EXISTS (SELECT 1 FROM carreras c WHERE c.idCarrera = a.idCarrera)
ON DUPLICATE KEY UPDATE nombreCompleto = VALUES(nombreCompleto), cargoCurricular = VALUES(cargoCurricular), idCarrera = VALUES(idCarrera), idPeriodo = VALUES(idPeriodo);

SET FOREIGN_KEY_CHECKS = 1;
SET SQL_SAFE_UPDATES = 1;