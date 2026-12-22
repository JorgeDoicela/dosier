import api from '../api/axios_config';

// ─────────────────────────────────────────────────────────────
//  Tipos y Contratos DTO
// ─────────────────────────────────────────────────────────────

export interface VerificationResultDto {
    valido: boolean;
    tipoDocumento?: string;
    templateCode?: string;
    tituloDocumento?: string;
    traceabilityCode?: string;
    docHash?: string;
    firmadoEn?: string;
    firmanteNombre?: string;
    firmanteRol?: string;
    carrera?: string;
    periodo?: string;
    fechaEmision?: string;
    estado?: string;
    metadata?: Record<string, any>;
    [key: string]: any;
}

export interface VerificationSignatureDto {
    firma_code?: string;
    firmaCode?: string;
    firmante_nombre?: string;
    firmanteNombre?: string;
    firmante_rol?: string;
    firmanteRol?: string;
    fecha_firma?: string;
    fechaFirma?: string;
    doc_hash?: string;
    docHash?: string;
    es_valida?: boolean;
    esValida?: boolean;
    revocada_en?: string;
    motivo_revocacion?: string;
}

export interface DocenteSearchItemDto {
    id_profesor: string;
    id_usuario?: number;
    nombre_completo: string;
    email?: string;
    titulo?: string;
    rol_principal?: string;
    total_asignaturas: number;
    total_documentos: number;
    total_firmas?: number;
    carreras: string[];
}

export interface DocenteAsignaturaResumenDto {
    id_asignacion: number;
    codigo_asignatura: string;
    nombre_asignatura: string;
    carrera: string;
    periodo: string;
    modalidad: string;
    semestre: string;
    paralelo: string;
}

export interface DocenteDocumentoResumenDto {
    tipo_origen: 'PEA' | 'INSTANCIA' | string;
    documento_uuid: string;
    entity_uuid?: string;
    titulo: string;
    asignatura?: string;
    codigo_plantilla: string;
    estado: string;
    carrera?: string;
    periodo?: string;
    traceability_code?: string;
    file_hash?: string;
    fecha_creacion: string;
    fecha_actualizacion: string;
    firmas: VerificationSignatureDto[];
}

export interface DocenteTimelineEventoDto {
    fecha: string;
    tipo: 'TRAZABILIDAD_PEA' | 'FIRMA' | 'AUDITORIA_DOC' | string;
    documento_uuid: string;
    documento_titulo: string;
    accion: string;
    actor: string;
    detalle?: string;
    estado_anterior?: string;
    estado_nuevo?: string;
    firma_code?: string;
}

export interface DocenteTrazabilidadResultDto {
    docente: DocenteSearchItemDto;
    periodo_consultado?: string;
    asignaturas: DocenteAsignaturaResumenDto[];
    documentos: DocenteDocumentoResumenDto[];
    recorrido: DocenteTimelineEventoDto[];
}

// ─────────────────────────────────────────────────────────────
//  Servicio de Verificación Pública Forense y Seguimiento RBAC
// ─────────────────────────────────────────────────────────────

export const verificationService = {
    /**
     * Verifica la validez y autenticidad pública de un documento mediante su código de trazabilidad o firma.
     * @param code Código de trazabilidad o DFRM-* del documento.
     */
    verifyDocument: (code: string): Promise<VerificationResultDto> =>
        api.get(`/documents/verify/${encodeURIComponent(code.trim())}`).then(r => r.data),

    /**
     * Busca docentes visibles según el alcance RBAC del usuario autenticado.
     */
    buscarDocentes: (params?: { q?: string; idPeriodo?: string; idCarrera?: number }): Promise<DocenteSearchItemDto[]> =>
        api.get('/documents/docentes/buscar', { params }).then(r => r.data),

    /**
     * Obtiene el expediente completo (asignaturas, documentos y recorrido) de un docente validado por RBAC.
     */
    obtenerRecorridoDocente: (idProfesor: string, idPeriodo?: string): Promise<DocenteTrazabilidadResultDto> =>
        api.get(`/documents/docentes/${encodeURIComponent(idProfesor)}/recorrido`, {
            params: idPeriodo ? { idPeriodo } : undefined,
        }).then(r => r.data),
};

export default verificationService;
