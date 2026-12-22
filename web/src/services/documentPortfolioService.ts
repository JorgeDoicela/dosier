import api from '../api/axios_config';

export interface TemplateCatalogItem {
    code: string;
    name: string;
    description?: string | null;
    scope_type: 'ASIGNATURA' | 'DOCENTE' | 'CARRERA' | 'INSTITUCIONAL' | string;
    cardinality: 'SINGLE' | 'MULTIPLE' | string;
    version: number;
    requires_signature: boolean;
    has_inheritance: boolean;
    source_template_code?: string | null;
    allows_collaboration?: boolean;
}

export interface PortfolioDocumentSummary {
    uuid: string;
    template_code: string;
    template_name: string;
    scope_type: string;
    cardinality: string;
    sequence_number: number;
    title?: string | null;
    workflow_state: string;
    state: number;
    content_version: number;
    firmas_completadas: number;
    firmas_requeridas: number;
    has_parent_update: boolean;
    parent_template_code?: string | null;
    parent_instance_uuid?: string | null;
    updated_at: string;
    approved_at?: string | null;
    colaboradores_activos?: number;
    colaboradores_pendientes?: number;
}

export interface ExpedientePortfolio {
    id_expediente: number;
    uuid_expediente: string;
    id_asignacion?: number | null;
    id_periodo?: string | null;
    id_carrera: number;
    id_asignatura: number;
    nombre_asignatura?: string | null;
    codigo_asignatura?: string | null;
    nombre_carrera?: string | null;
    plantillas_disponibles: TemplateCatalogItem[];
    documentos: PortfolioDocumentSummary[];
    es_propietario?: boolean;
}

export interface CreatePortfolioInstancePayload {
    template_code: string;
    id_expediente?: number | null;
    entity_uuid?: string | null;
    id_periodo?: string | null;
    id_carrera?: number | null;
    id_asignatura?: number | null;
    id_asignacion?: number | null;
    title?: string | null;
    inherit_from_parent?: boolean;
}

export interface CreatePortfolioInstanceResponse {
    success: boolean;
    error?: string | null;
    document?: PortfolioDocumentSummary | null;
    inherited_from_parent: boolean;
    parent_instance_uuid?: string | null;
}

export interface SyncFromParentResponse {
    success: boolean;
    error?: string | null;
    fields_synced: number;
    new_parent_version: number;
}

export interface DocumentCapabilities {
    instance_uuid: string;
    template_code: string;
    scope_type: string;
    workflow_state: string;
    etapa_actual: number;
    total_etapas: number;
    rol_requerido_actual?: string | null;
    siguiente_estado?: string | null;
    puede_editar: boolean;
    puede_enviar_revision: boolean;
    puede_observar: boolean;
    puede_firmar: boolean;
    rol_firma_actual?: string | null;
    firmas_completadas: number;
    firmas_requeridas: number;
    es_aprobado: boolean;
    rol_acceso: string;
}

export interface DocumentObservacion {
    id_observacion: number;
    uuid: string;
    instance_uuid: string;
    seccion: string;
    descripcion: string;
    estado: string;
    id_usuario_autor?: number | null;
    nombre_autor?: string | null;
    rol_autor?: string | null;
    respuesta_docente?: string | null;
    fecha_creacion: string;
    fecha_subsanacion?: string | null;
}

export interface DocumentTrazabilidad {
    id_trazabilidad: number;
    instance_uuid: string;
    estado_anterior?: string | null;
    estado_nuevo: string;
    etapa_workflow?: string | null;
    motivo?: string | null;
    id_usuario?: number | null;
    nombre_usuario?: string | null;
    rol_usuario?: string | null;
    hash_integridad_sha256?: string | null;
    fecha_transicion: string;
}

export interface DocumentColaborador {
    id_colaborador: number;
    instance_uuid: string;
    id_sigafi_docente: string;
    nombre_docente?: string | null;
    rol_colaboracion: string;
    estado_invitacion: string;
    fecha_invitacion: string;
    fecha_respuesta?: string | null;
}

export interface DocumentColaboracionInvitacion {
    id_colaborador: number;
    instance_uuid: string;
    template_code: string;
    template_name: string;
    title?: string | null;
    id_expediente?: number | null;
    nombre_asignatura?: string | null;
    nombre_carrera?: string | null;
    id_periodo?: string | null;
    nombre_propietario?: string | null;
    rol_colaboracion: string;
    estado_invitacion: string;
    fecha_invitacion: string;
    workflow_state?: string | null;
}

export interface DocenteDirectorioItem {
    id_sigafi: string;
    nombre_completo: string;
    correo?: string | null;
}

export interface PortfolioTrayItem {
    uuid: string;
    template_code: string;
    template_name: string;
    scope_type: string;
    sequence_number: number;
    title?: string | null;
    workflow_state: string;
    id_periodo?: string | null;
    id_carrera?: number | null;
    nombre_carrera?: string | null;
    id_asignatura?: number | null;
    nombre_asignatura?: string | null;
    id_docente_propietario?: string | null;
    nombre_docente?: string | null;
    firmas_completadas: number;
    firmas_requeridas: number;
    updated_at: string;
    approved_at?: string | null;
    id_expediente?: number | null;
    entity_uuid?: string | null;
    codigo_asignatura?: string | null;
    nivel?: string | null;
    modalidad?: string | null;
    paralelo?: string | null;
    colaboradores_activos?: number;
    colaboradores_pendientes?: number;
}

export interface SupervisionExpediente {
    id_expediente: number;
    uuid_expediente: string;
    id_periodo: string;
    id_carrera: number;
    nombre_carrera?: string | null;
    id_asignatura: number;
    nombre_asignatura?: string | null;
    codigo_asignatura?: string | null;
    nivel?: string | null;
    modalidad?: string | null;
    paralelo?: string | null;
    id_docente_responsable?: string | null;
    nombre_docente?: string | null;
    total_plantillas_requeridas: number;
    total_documentos: number;
    pendientes_revision: number;
    observados: number;
    aprobados: number;
    borradores: number;
    ultima_actualizacion: string;
    documentos: PortfolioTrayItem[];
}

export interface DocumentValidationResultDto {
    is_valid: boolean;
    errors: string[];
    metrics?: Record<string, unknown> | null;
}

export interface PortfolioTemplateAnalytics {
    template_code: string;
    template_name: string;
    scope_type: string;
    total: number;
    borrador: number;
    en_revision: number;
    observado: number;
    aprobado: number;
}

export const documentPortfolioService = {
    async getTemplateCatalog(scopeType?: string): Promise<TemplateCatalogItem[]> {
        const res = await api.get('/documents/instances/portfolio/templates', {
            params: scopeType ? { scopeType } : undefined,
        });
        return Array.isArray(res.data) ? res.data : [];
    },

    async getExpedientePortfolio(idExpediente: number): Promise<ExpedientePortfolio> {
        const res = await api.get(`/documents/instances/portfolio/expediente/${idExpediente}`);
        return res.data;
    },

    async getScopeDocuments(
        scopeType: 'DOCENTE' | 'CARRERA' | 'INSTITUCIONAL',
        params?: { idPeriodo?: string; idCarrera?: number; idDocente?: string }
    ): Promise<PortfolioDocumentSummary[]> {
        const res = await api.get('/documents/instances/portfolio/scope', {
            params: { scopeType, ...params },
        });
        return Array.isArray(res.data) ? res.data : [];
    },

    async createPortfolioInstance(
        payload: CreatePortfolioInstancePayload
    ): Promise<CreatePortfolioInstanceResponse> {
        const res = await api.post('/documents/instances/portfolio', payload);
        return res.data;
    },

    async syncFromParent(uuid: string, overwrite = false): Promise<SyncFromParentResponse> {
        const res = await api.post(`/documents/instances/${uuid}/sync-parent`, null, {
            params: { overwrite },
        });
        return res.data;
    },

    async getCapabilities(uuid: string): Promise<DocumentCapabilities> {
        const res = await api.get(`/documents/instances/${uuid}/capabilities`);
        return res.data;
    },

    async validateInstance(uuid: string): Promise<DocumentValidationResultDto> {
        const res = await api.get(`/documents/instances/${uuid}/validate`);
        return res.data;
    },

    async transitionWorkflow(uuid: string, estadoDestino: string, motivo?: string) {
        const res = await api.patch(`/documents/instances/${uuid}/workflow`, {
            estado_destino: estadoDestino,
            motivo: motivo ?? null,
        });
        return res.data;
    },

    async getObservaciones(uuid: string): Promise<DocumentObservacion[]> {
        const res = await api.get(`/documents/instances/${uuid}/observaciones`);
        return Array.isArray(res.data) ? res.data : [];
    },

    async addObservacion(uuid: string, seccion: string, descripcion: string): Promise<DocumentObservacion> {
        const res = await api.post(`/documents/instances/${uuid}/observaciones`, {
            seccion,
            descripcion,
        });
        return res.data;
    },

    async subsanarObservacion(uuid: string, obsUuid: string, respuestaDocente: string): Promise<void> {
        await api.patch(`/documents/instances/${uuid}/observaciones/${obsUuid}/subsanar`, {
            respuesta_docente: respuestaDocente,
        });
    },

    async deleteObservacion(uuid: string, idObservacion: number): Promise<void> {
        await api.delete(`/documents/instances/${uuid}/observaciones/${idObservacion}`);
    },

    async getTrazabilidad(uuid: string): Promise<DocumentTrazabilidad[]> {
        const res = await api.get(`/documents/instances/${uuid}/trazabilidad`);
        return Array.isArray(res.data) ? res.data : [];
    },

    async getColaboradores(uuid: string): Promise<DocumentColaborador[]> {
        const res = await api.get(`/documents/instances/${uuid}/colaboradores`);
        return Array.isArray(res.data) ? res.data : [];
    },

    async inviteColaborador(uuid: string, idSigafiDocente: string, rolColaboracion = 'COAUTOR'): Promise<DocumentColaborador> {
        const res = await api.post(`/documents/instances/${uuid}/colaboradores`, {
            id_sigafi_docente: idSigafiDocente,
            rol_colaboracion: rolColaboracion,
        });
        return res.data;
    },

    async respondColaboracion(uuid: string, aceptar: boolean): Promise<void> {
        await api.patch(`/documents/instances/${uuid}/colaboradores/responder`, { aceptar });
    },

    async removeColaborador(uuid: string, idColaborador: number): Promise<void> {
        await api.delete(`/documents/instances/${uuid}/colaboradores/${idColaborador}`);
    },

    async getMisInvitacionesColaboracion(): Promise<DocumentColaboracionInvitacion[]> {
        const res = await api.get('/documents/instances/colaboradores/mis-invitaciones');
        return Array.isArray(res.data) ? res.data : [];
    },

    async getMisColaboracionesActivas(): Promise<DocumentColaboracionInvitacion[]> {
        const res = await api.get('/documents/instances/colaboradores/mis-colaboraciones');
        return Array.isArray(res.data) ? res.data : [];
    },

    async getDocentesDirectorio(query?: string): Promise<DocenteDirectorioItem[]> {
        const res = await api.get('/documents/instances/colaboradores/directorio', {
            params: query?.trim() ? { q: query.trim() } : undefined,
        });
        return Array.isArray(res.data) ? res.data : [];
    },

    async getPortfolioTray(params?: {
        templateCode?: string;
        idPeriodo?: string;
        idCarrera?: number;
        workflowState?: string;
    }): Promise<PortfolioTrayItem[]> {
        const res = await api.get('/documents/instances/portfolio/tray', { params });
        return Array.isArray(res.data) ? res.data : [];
    },

    async getPortfolioAnalytics(params?: {
        idPeriodo?: string;
        idCarrera?: number;
    }): Promise<PortfolioTemplateAnalytics[]> {
        const res = await api.get('/documents/instances/portfolio/analytics', { params });
        return Array.isArray(res.data) ? res.data : [];
    },

    async getSupervisionExpedientes(params?: {
        idPeriodo?: string;
        idCarrera?: number;
        templateCode?: string;
    }): Promise<SupervisionExpediente[]> {
        const res = await api.get('/documents/instances/portfolio/supervision-expedientes', { params });
        return Array.isArray(res.data) ? res.data : [];
    },
};
