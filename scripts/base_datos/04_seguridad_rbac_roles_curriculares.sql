-- =============================================================================
--  SISTEMA DOSIER - GOBERNANZA CURRICULAR Y GESTIÓN DOCUMENTAL (ISTPET)
--  Script 04: Configuración de Seguridad RBAC y Roles Curriculares Oficiales
--  Base de Datos: sigafi_es | Motor: MySQL 8.0+ / MariaDB 10.5+
--  Convención SIGAFI: códigos de sistema, roles, módulos y operaciones en
--  minúsculas snake_case (alineado con grecuh, bien, gacad, gadmi, bita).
--  Tablas RBAC compartidas en sigafi_es (rbac_sistema, rbac_rol, rbac_modulo,
--  rbac_operacion, rbac_usuario_rol): opera únicamente sobre 'dosier' sin
--  duplicar tablas ni afectar a 'diitra' ni otros sistemas de SIGAFI.
-- =============================================================================

USE sigafi_es;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

-- -----------------------------------------------------------------------------
-- 1. REGISTRO / NORMALIZACIÓN DEL SISTEMA 'dosier' EN rbac_sistema
--    Nota: rbac_sistema.detalle tiene restricción varchar(50).
--    Se resuelve estrictamente por codigo ('dosier') sin sobreescribir IDs
--    que pudieran pertenecer a otros sistemas en producción.
-- -----------------------------------------------------------------------------
INSERT INTO rbac_sistema (codigo, detalle, url, icono)
SELECT 'dosier', 'Gestión Curricular y Acreditación ISTPET', '/', 'description'
WHERE NOT EXISTS (
    SELECT 1 FROM rbac_sistema WHERE LOWER(CONVERT(codigo USING utf8mb4)) = 'dosier'
);

UPDATE rbac_sistema
SET codigo  = 'dosier',
    detalle = 'Gestión Curricular y Acreditación ISTPET',
    url     = COALESCE(NULLIF(url, ''), '/'),
    icono   = COALESCE(NULLIF(icono, ''), 'description')
WHERE LOWER(CONVERT(codigo USING utf8mb4)) = 'dosier';

SET @idSistemaDosier = (
    SELECT idSistema
    FROM rbac_sistema
    WHERE LOWER(CONVERT(codigo USING utf8mb4)) = 'dosier'
    LIMIT 1
);

-- -----------------------------------------------------------------------------
-- 2. LIMPIEZA IDEMPOTENTE DE LA MATRIZ DE PERMISOS DEL SISTEMA 'dosier'
--    Nota: Se preservan las asignaciones de usuarios en rbac_usuario_rol para
--    no perder roles asignados desde GADMI o manualmente en producción.
-- -----------------------------------------------------------------------------
DELETE rmo FROM rbac_rol_modulo_operacion rmo
JOIN rbac_modulos_operaciones mo ON rmo.idModulosOperaciones = mo.idModulosOperaciones
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier;

DELETE mo FROM rbac_modulos_operaciones mo
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier;

DELETE FROM rbac_modulos
WHERE id_sistema = @idSistemaDosier;

-- -----------------------------------------------------------------------------
-- 3. CATÁLOGO DE OPERACIONES ATÓMICAS (rbac_operaciones) EN MINÚSCULAS
--    Reutiliza operaciones base de SIGAFI (ver, crear, editar, eliminar,
--    aprobar, ver-auditoria) y normaliza las operaciones propias de DOSIER.
-- -----------------------------------------------------------------------------
UPDATE rbac_operaciones
SET NombreOperacion = LOWER(NombreOperacion)
WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) IN (
    'gestionar', 'reportes', 'cowork', 'observar',
    'subsanar', 'avalar_carrera', 'avalar_academico', 'exportar_pdf'
);

INSERT INTO rbac_operaciones (NombreOperacion)
SELECT op FROM (
    SELECT 'ver' AS op UNION
    SELECT 'crear' UNION
    SELECT 'editar' UNION
    SELECT 'eliminar' UNION
    SELECT 'gestionar' UNION
    SELECT 'reportes' UNION
    SELECT 'aprobar' UNION
    SELECT 'ver-auditoria' UNION
    SELECT 'cowork' UNION
    SELECT 'observar' UNION
    SELECT 'subsanar' UNION
    SELECT 'avalar_carrera' UNION
    SELECT 'avalar_academico' UNION
    SELECT 'exportar_pdf'
) AS nuevas_ops
WHERE NOT EXISTS (
    SELECT 1 FROM rbac_operaciones
    WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = LOWER(nuevas_ops.op)
);

-- -----------------------------------------------------------------------------
-- 4. ROLES CURRICULARES OFICIALES DE DOSIER (rbac_rol)
--    Nota: rbac_rol.codigo_rol tiene restricción varchar(25).
--    Se migran in-place a minúsculas preservando idRol y rbac_usuario_rol.
-- -----------------------------------------------------------------------------
-- Rol 1: Administrador del Sistema (12 chars)
INSERT INTO rbac_rol (Nombre, codigo_rol, esActivo)
SELECT 'Administrador DOSIER', 'dosier_admin', 1
WHERE NOT EXISTS (SELECT 1 FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_admin');
UPDATE rbac_rol
SET codigo_rol = 'dosier_admin', Nombre = 'Administrador DOSIER', esActivo = 1
WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_admin';

-- Rol 2: Docente (14 chars) - Nombre calificado para evitar homonimia con 'Docente' de GACAD en GADMI
INSERT INTO rbac_rol (Nombre, codigo_rol, esActivo)
SELECT 'Docente DOSIER', 'dosier_docente', 1
WHERE NOT EXISTS (SELECT 1 FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_docente');
UPDATE rbac_rol
SET codigo_rol = 'dosier_docente', Nombre = 'Docente DOSIER', esActivo = 1
WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_docente';

-- Rol 3: Coordinador de Carrera - Revisor Curricular (20 chars)
INSERT INTO rbac_rol (Nombre, codigo_rol, esActivo)
SELECT 'Coordinador de Carrera DOSIER', 'dosier_coord_carrera', 1
WHERE NOT EXISTS (SELECT 1 FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_coord_carrera');
UPDATE rbac_rol
SET codigo_rol = 'dosier_coord_carrera', Nombre = 'Coordinador de Carrera DOSIER', esActivo = 1
WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_coord_carrera';

-- Rol 4: Coordinación Académica - Revisor Metodológico (17 chars)
INSERT INTO rbac_rol (Nombre, codigo_rol, esActivo)
SELECT 'Coordinación Académica DOSIER', 'dosier_coord_acad', 1
WHERE NOT EXISTS (SELECT 1 FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_coord_acad');
UPDATE rbac_rol
SET codigo_rol = 'dosier_coord_acad', Nombre = 'Coordinación Académica DOSIER', esActivo = 1
WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_coord_acad';

-- Rol 5: Vicerrectorado Académico - Aprobador Oficial y Legalizador (18 chars)
INSERT INTO rbac_rol (Nombre, codigo_rol, esActivo)
SELECT 'Vicerrectorado Académico DOSIER', 'dosier_vicerrector', 1
WHERE NOT EXISTS (SELECT 1 FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_vicerrector');
UPDATE rbac_rol
SET codigo_rol = 'dosier_vicerrector', Nombre = 'Vicerrectorado Académico DOSIER', esActivo = 1
WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_vicerrector';

-- -----------------------------------------------------------------------------
-- 5. MÓDULOS CURRICULARES DE DOSIER (rbac_modulos) EN MINÚSCULAS
-- -----------------------------------------------------------------------------
INSERT INTO rbac_modulos (id_sistema, Nombre, esActivo) VALUES
(@idSistemaDosier, 'pea', 1),
(@idSistemaDosier, 'gobernanza_curricular', 1),
(@idSistemaDosier, 'auditoria_caces', 1),
(@idSistemaDosier, 'configuracion', 1);

-- -----------------------------------------------------------------------------
-- 6. MATRIZ DE MÓDULOS Y OPERACIONES (rbac_modulos_operaciones)
-- -----------------------------------------------------------------------------
SET @modPEA = (SELECT idModulos FROM rbac_modulos WHERE id_sistema = @idSistemaDosier AND LOWER(CONVERT(Nombre USING utf8mb4)) = 'pea' LIMIT 1);
SET @modGob = (SELECT idModulos FROM rbac_modulos WHERE id_sistema = @idSistemaDosier AND LOWER(CONVERT(Nombre USING utf8mb4)) = 'gobernanza_curricular' LIMIT 1);
SET @modAud = (SELECT idModulos FROM rbac_modulos WHERE id_sistema = @idSistemaDosier AND LOWER(CONVERT(Nombre USING utf8mb4)) = 'auditoria_caces' LIMIT 1);
SET @modCfg = (SELECT idModulos FROM rbac_modulos WHERE id_sistema = @idSistemaDosier AND LOWER(CONVERT(Nombre USING utf8mb4)) = 'configuracion' LIMIT 1);

SET @opVer          = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'ver' LIMIT 1);
SET @opEditar       = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'editar' LIMIT 1);
SET @opCrear        = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'crear' LIMIT 1);
SET @opEliminar     = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'eliminar' LIMIT 1);
SET @opGestionar    = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'gestionar' LIMIT 1);
SET @opReportes     = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'reportes' LIMIT 1);
SET @opAprobar      = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'aprobar' LIMIT 1);
SET @opVerAud       = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'ver-auditoria' LIMIT 1);
SET @opCowork       = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'cowork' LIMIT 1);
SET @opObservar     = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'observar' LIMIT 1);
SET @opSubsanar     = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'subsanar' LIMIT 1);
SET @opAvalCarrera  = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'avalar_carrera' LIMIT 1);
SET @opAvalAcad     = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'avalar_academico' LIMIT 1);
SET @opExportarPdf  = (SELECT idOperaciones FROM rbac_operaciones WHERE LOWER(CONVERT(NombreOperacion USING utf8mb4)) = 'exportar_pdf' LIMIT 1);

-- Operaciones del Módulo pea
INSERT INTO rbac_modulos_operaciones (idModulos, idOperaciones, fecha_creacion, esActivo) VALUES
(@modPEA, @opVer, CURDATE(), 1),
(@modPEA, @opCrear, CURDATE(), 1),
(@modPEA, @opEditar, CURDATE(), 1),
(@modPEA, @opCowork, CURDATE(), 1),
(@modPEA, @opObservar, CURDATE(), 1),
(@modPEA, @opSubsanar, CURDATE(), 1),
(@modPEA, @opAvalCarrera, CURDATE(), 1),
(@modPEA, @opAvalAcad, CURDATE(), 1),
(@modPEA, @opAprobar, CURDATE(), 1),
(@modPEA, @opExportarPdf, CURDATE(), 1);

-- Operaciones del Módulo gobernanza_curricular
INSERT INTO rbac_modulos_operaciones (idModulos, idOperaciones, fecha_creacion, esActivo) VALUES
(@modGob, @opVer, CURDATE(), 1),
(@modGob, @opGestionar, CURDATE(), 1);

-- Operaciones del Módulo auditoria_caces
INSERT INTO rbac_modulos_operaciones (idModulos, idOperaciones, fecha_creacion, esActivo) VALUES
(@modAud, @opVerAud, CURDATE(), 1),
(@modAud, @opReportes, CURDATE(), 1);

-- Operaciones del Módulo configuracion
INSERT INTO rbac_modulos_operaciones (idModulos, idOperaciones, fecha_creacion, esActivo) VALUES
(@modCfg, @opVer, CURDATE(), 1),
(@modCfg, @opEditar, CURDATE(), 1);

-- -----------------------------------------------------------------------------
-- 7. ASIGNACIÓN DE PERMISOS A CADA ROL (rbac_rol_modulo_operacion)
-- -----------------------------------------------------------------------------
SET @rolAdmin    = (SELECT idRol FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_admin' LIMIT 1);
SET @rolDocente  = (SELECT idRol FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_docente' LIMIT 1);
SET @rolCoordCar = (SELECT idRol FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_coord_carrera' LIMIT 1);
SET @rolCoordAca = (SELECT idRol FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_coord_acad' LIMIT 1);
SET @rolVicerrec = (SELECT idRol FROM rbac_rol WHERE LOWER(CONVERT(codigo_rol USING utf8mb4)) = 'dosier_vicerrector' LIMIT 1);

-- A. Asignar TODOS los permisos del sistema dosier al rol dosier_admin
INSERT INTO rbac_rol_modulo_operacion (idRol, idModulosOperaciones, fecha_asignacion, esActivo)
SELECT @rolAdmin, mo.idModulosOperaciones, CURDATE(), 1
FROM rbac_modulos_operaciones mo
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier;

-- B. Asignar permisos al rol dosier_docente
INSERT INTO rbac_rol_modulo_operacion (idRol, idModulosOperaciones, fecha_asignacion, esActivo)
SELECT @rolDocente, mo.idModulosOperaciones, CURDATE(), 1
FROM rbac_modulos_operaciones mo
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier
  AND (
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'pea' AND mo.idOperaciones IN (@opVer, @opCrear, @opEditar, @opCowork, @opSubsanar, @opExportarPdf)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'gobernanza_curricular' AND mo.idOperaciones = @opVer) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'configuracion' AND mo.idOperaciones = @opVer)
  );

-- C. Asignar permisos al rol dosier_coord_carrera
INSERT INTO rbac_rol_modulo_operacion (idRol, idModulosOperaciones, fecha_asignacion, esActivo)
SELECT @rolCoordCar, mo.idModulosOperaciones, CURDATE(), 1
FROM rbac_modulos_operaciones mo
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier
  AND (
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'pea' AND mo.idOperaciones IN (@opVer, @opObservar, @opAvalCarrera, @opExportarPdf)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'gobernanza_curricular' AND mo.idOperaciones IN (@opVer, @opGestionar)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'auditoria_caces' AND mo.idOperaciones = @opReportes) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'configuracion' AND mo.idOperaciones = @opVer)
  );

-- D. Asignar permisos al rol dosier_coord_acad
INSERT INTO rbac_rol_modulo_operacion (idRol, idModulosOperaciones, fecha_asignacion, esActivo)
SELECT @rolCoordAca, mo.idModulosOperaciones, CURDATE(), 1
FROM rbac_modulos_operaciones mo
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier
  AND (
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'pea' AND mo.idOperaciones IN (@opVer, @opObservar, @opAvalAcad, @opExportarPdf)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'gobernanza_curricular' AND mo.idOperaciones IN (@opVer, @opGestionar)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'auditoria_caces' AND mo.idOperaciones IN (@opVerAud, @opReportes)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'configuracion' AND mo.idOperaciones = @opVer)
  );

-- E. Asignar permisos al rol dosier_vicerrector
INSERT INTO rbac_rol_modulo_operacion (idRol, idModulosOperaciones, fecha_asignacion, esActivo)
SELECT @rolVicerrec, mo.idModulosOperaciones, CURDATE(), 1
FROM rbac_modulos_operaciones mo
JOIN rbac_modulos m ON mo.idModulos = m.idModulos
WHERE m.id_sistema = @idSistemaDosier
  AND (
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'pea' AND mo.idOperaciones IN (@opVer, @opObservar, @opAprobar, @opExportarPdf)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'gobernanza_curricular' AND mo.idOperaciones IN (@opVer, @opGestionar)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'auditoria_caces' AND mo.idOperaciones IN (@opVerAud, @opReportes)) OR
      (LOWER(CONVERT(m.Nombre USING utf8mb4)) = 'configuracion' AND mo.idOperaciones IN (@opVer, @opEditar))
  );

-- -----------------------------------------------------------------------------
-- 8. SINCRONIZACIÓN DE AUTORIDADES CURRICULARES Y DOCENTES
--    Nota sobre administración en producción (estándar SIGAFI):
--    El rol 'dosier_admin' se asigna mediante GADMI (Gestión Administración de
--    Sistemas) o manualmente en rbac_usuario_rol, igual que grecuh_admin,
--    bien_admin, gacad_admin, gadmi_admin y bita_admin. Nunca se muta la
--    columna global usuarios.administrador ni se queman cédulas personales aquí.
--    Ejemplo manual para producción (reemplazar <CEDULA_ADMIN>):
--      INSERT INTO rbac_usuario_rol (idUsuario, idRol, fecha_creacion, esActivo)
--      SELECT u.idUsuario, @rolAdmin, CURDATE(), 1
--      FROM usuarios u
--      WHERE u.idSigafi = '<CEDULA_ADMIN>'
--        AND NOT EXISTS (
--            SELECT 1 FROM rbac_usuario_rol ur
--            WHERE ur.idUsuario = u.idUsuario AND ur.idRol = @rolAdmin
--        );
-- -----------------------------------------------------------------------------
-- 8.1 Garantizar existencia de cuenta en 'usuarios' para las autoridades curriculares designadas
INSERT INTO usuarios (idSigafi, tablaSigafi, nombre, contrasenia, activo, administrador, emailInstitucional)
SELECT TRIM(aut.idSigafi), 'profesor', aut.nombreCompleto, TRIM(aut.idSigafi), 1, 0,
       COALESCE((SELECT p.emailInstitucional FROM profesores p WHERE TRIM(CONVERT(p.idProfesor USING utf8mb4)) = TRIM(CONVERT(aut.idSigafi USING utf8mb4)) LIMIT 1), CONCAT(LOWER(REPLACE(TRIM(aut.idSigafi), ' ', '')), '@istpet.edu.ec'))
FROM doc_autoridades_curriculares aut
WHERE aut.esActivo = 1
  AND NOT EXISTS (
      SELECT 1 FROM usuarios u WHERE TRIM(CONVERT(u.idSigafi USING utf8mb4)) = TRIM(CONVERT(aut.idSigafi USING utf8mb4))
  );

-- 8.2 Sincronizar asignación de roles curriculares oficiales de autoridades activas
--     (reactiva filas previamente inactivas sin duplicar e inserta las faltantes)
UPDATE rbac_usuario_rol ur
JOIN usuarios u ON ur.idUsuario = u.idUsuario
JOIN doc_autoridades_curriculares aut ON TRIM(CONVERT(aut.idSigafi USING utf8mb4)) = TRIM(CONVERT(u.idSigafi USING utf8mb4))
SET ur.esActivo = 1,
    ur.fecha_modificacion = CURDATE()
WHERE aut.esActivo = 1
  AND ur.esActivo = 0
  AND ur.idRol = CASE CONVERT(aut.cargoCurricular USING utf8mb4)
                     WHEN 'VICERRECTOR' THEN @rolVicerrec
                     WHEN 'COORD_ACADEMICO' THEN @rolCoordAca
                     WHEN 'COORD_CARRERA' THEN @rolCoordCar
                 END;

INSERT INTO rbac_usuario_rol (idUsuario, idRol, fecha_creacion, esActivo)
SELECT u.idUsuario,
       CASE CONVERT(aut.cargoCurricular USING utf8mb4)
           WHEN 'VICERRECTOR' THEN @rolVicerrec
           WHEN 'COORD_ACADEMICO' THEN @rolCoordAca
           WHEN 'COORD_CARRERA' THEN @rolCoordCar
       END AS idRol,
       CURDATE(), 1
FROM doc_autoridades_curriculares aut
JOIN usuarios u ON TRIM(CONVERT(aut.idSigafi USING utf8mb4)) = TRIM(CONVERT(u.idSigafi USING utf8mb4))
WHERE aut.esActivo = 1
  AND NOT EXISTS (
      SELECT 1 FROM rbac_usuario_rol ur
      WHERE ur.idUsuario = u.idUsuario
        AND ur.idRol = CASE CONVERT(aut.cargoCurricular USING utf8mb4)
                           WHEN 'VICERRECTOR' THEN @rolVicerrec
                           WHEN 'COORD_ACADEMICO' THEN @rolCoordAca
                           WHEN 'COORD_CARRERA' THEN @rolCoordCar
                       END
  );

-- 8.2.1 Desactivar roles de autoridad curricular cuya designación fue dada de baja
--       (solo si el usuario no posee otra designación activa vigente para ese mismo cargo)
UPDATE rbac_usuario_rol ur
JOIN usuarios u ON ur.idUsuario = u.idUsuario
SET ur.esActivo = 0,
    ur.fecha_modificacion = CURDATE()
WHERE (ur.esActivo = 1 OR ur.esActivo IS NULL)
  AND ur.idRol IN (@rolVicerrec, @rolCoordAca, @rolCoordCar)
  AND EXISTS (
      SELECT 1
      FROM doc_autoridades_curriculares aut_inact
      WHERE TRIM(CONVERT(aut_inact.idSigafi USING utf8mb4)) = TRIM(CONVERT(u.idSigafi USING utf8mb4))
        AND aut_inact.esActivo = 0
        AND ur.idRol = CASE CONVERT(aut_inact.cargoCurricular USING utf8mb4)
                           WHEN 'VICERRECTOR' THEN @rolVicerrec
                           WHEN 'COORD_ACADEMICO' THEN @rolCoordAca
                           WHEN 'COORD_CARRERA' THEN @rolCoordCar
                       END
  )
  AND NOT EXISTS (
      SELECT 1
      FROM doc_autoridades_curriculares aut_act
      WHERE TRIM(CONVERT(aut_act.idSigafi USING utf8mb4)) = TRIM(CONVERT(u.idSigafi USING utf8mb4))
        AND aut_act.esActivo = 1
        AND ur.idRol = CASE CONVERT(aut_act.cargoCurricular USING utf8mb4)
                           WHEN 'VICERRECTOR' THEN @rolVicerrec
                           WHEN 'COORD_ACADEMICO' THEN @rolCoordAca
                           WHEN 'COORD_CARRERA' THEN @rolCoordCar
                       END
  );

-- 8.3 Asignar rol dosier_docente a todos los docentes activos (tanto usuarios.tablaSigafi = 'profesor'
--     como usuarios cuya cédula figure activa en la nómina 'profesores' aunque su tablaSigafi histórica
--     sea 'alumno' u 'otros', sin mutar nunca usuarios.tablaSigafi de SIGAFI)
UPDATE rbac_usuario_rol ur
JOIN usuarios u ON ur.idUsuario = u.idUsuario
SET ur.esActivo = 1,
    ur.fecha_modificacion = CURDATE()
WHERE ur.idRol = @rolDocente
  AND ur.esActivo = 0
  AND u.activo = 1
  AND (
      CONVERT(u.tablaSigafi USING utf8mb4) = 'profesor'
      OR EXISTS (
          SELECT 1
          FROM profesores p
          WHERE TRIM(CONVERT(p.idProfesor USING utf8mb4)) = TRIM(CONVERT(u.idSigafi USING utf8mb4))
            AND (p.activo = 1 OR p.activo IS NULL)
      )
  );

INSERT INTO rbac_usuario_rol (idUsuario, idRol, fecha_creacion, esActivo)
SELECT u.idUsuario, @rolDocente, CURDATE(), 1
FROM usuarios u
WHERE u.activo = 1
  AND (
      CONVERT(u.tablaSigafi USING utf8mb4) = 'profesor'
      OR EXISTS (
          SELECT 1
          FROM profesores p
          WHERE TRIM(CONVERT(p.idProfesor USING utf8mb4)) = TRIM(CONVERT(u.idSigafi USING utf8mb4))
            AND (p.activo = 1 OR p.activo IS NULL)
      )
  )
  AND NOT EXISTS (
      SELECT 1 FROM rbac_usuario_rol ur
      WHERE ur.idUsuario = u.idUsuario AND ur.idRol = @rolDocente
  );

SET FOREIGN_KEY_CHECKS = 1;
SET SQL_SAFE_UPDATES = 1;
