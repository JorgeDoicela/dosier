import api from '../api/axios_config';
import { getPeriodosAcademicos, type PeriodoAcademicoDto } from './periodosService';
import { getCarrerasInstitucionales as fetchCarrerasSsot } from './carrerasService';
import { isPeaBorrador } from '../pages/Curriculum/utils/peaStatusWorkflow';

// ─────────────────────────────────────────────────────────────
//  Tipos y Contratos DTO de Proyectos Curriculares
// ─────────────────────────────────────────────────────────────

export interface ProjectDetailDto {
    uuid: string;
    title?: string;
    titulo?: string;
    descripcion?: string;
    estado?: string;
    status?: string;
    codigo_institucional?: string;
    codigoInstitucional?: string;
    id_carrera?: number;
    idCarrera?: number;
    carrera?: string;
    carrera_nombre?: string;
    director_id?: string;
    director_nombre?: string;
    director_email?: string;
    members?: any[];
    [key: string]: any;
}


export interface ProjectActivityLogDto {
    id?: number;
    uuid?: string;
    project_uuid: string;
    user_name?: string;
    accion: string;
    descripcion?: string;
    fecha?: string;
    [key: string]: any;
}

export interface TraceabilityItemDto {
    uuid?: string;
    fase: string;
    estado: string;
    observacion?: string;
    created_at?: string;
    usuario_nombre?: string;
    [key: string]: any;
}

export interface DocenteCarreraDto {
    idCarrera?: number;
    id_carrera?: number;
    carrera1?: string;
    nombre_carrera?: string;
    carrera?: string;
    [key: string]: any;
}

// ─────────────────────────────────────────────────────────────
//  Servicio de Gestión de Proyectos Curriculares y Workspace
// ─────────────────────────────────────────────────────────────

export const curriculumProjectService = {
    /**
     * Obtiene el detalle completo del instrumento curricular (PEA o documento de aula).
     */
    getProjectDetail: async (projectUuid: string, _isPeaTemplate = true): Promise<ProjectDetailDto> => {
        try {
            const res = await api.get<any>(`/pea/uuid/${encodeURIComponent(projectUuid)}`);
            const data = res.data;
            return {
                uuid: data.uuid || projectUuid,
                titulo: data.nombre_asignatura || data.nombreAsignatura || data.titulo || '',
                title: data.nombre_asignatura || data.nombreAsignatura || data.titulo || '',
                estado: data.estado || 'Borrador',
                status: data.estado || 'Borrador',
                carrera: data.nombre_carrera || data.nombreCarrera || data.carrera || '',
                carrera_nombre: data.nombre_carrera || data.nombreCarrera || '',
                director_nombre: data.nombre_docente_elaborador || data.nombreDocenteElaborador || 'Docente Responsable',
                descripcion: data.objetivo_asignatura || data.objetivoAsignatura || '',
                descripcion_proyecto: data.objetivo_asignatura || data.objetivoAsignatura || '',
                codigo_institucional: data.codigo_asignatura || data.codigoAsignatura || '',
                id_carrera: data.id_carrera || data.idCarrera,
                es_colaborativo: Boolean(
                    data.es_colaborativo ??
                    data.esColaborativo ??
                    ((data.estado_colaboracion ?? data.estadoColaboracion) === 'Aprobada')
                ),
                estado_colaboracion: data.estado_colaboracion ?? data.estadoColaboracion ?? null,
                nombre_docente_colaborador: data.nombre_docente_colaborador ?? data.nombreDocenteColaborador ?? null,
                peaData: data,
                docentes: []
            };
        } catch {
            // Fallback para instancias universales del motor de documentos
            const docRes = await api.get<any>(`/documents/instances/${encodeURIComponent(projectUuid)}`);
            const doc = docRes.data;
            return {
                uuid: doc.uuid || projectUuid,
                titulo: doc.title || 'Documento Curricular',
                title: doc.title || 'Documento Curricular',
                estado: doc.status || 'Borrador',
                status: doc.status || 'Borrador',
                carrera: '',
                director_nombre: doc.created_by || 'Docente',
                docentes: []
            };
        }
    },

    /**
     * Obtiene el registro de actividad histórica de un proyecto o documento.
     */
    getActivity: (projectUuid: string, _params?: { page?: number; limit?: number }): Promise<any> =>
        api.get(`/documents/instances/${encodeURIComponent(projectUuid)}`).then(r => r.data).catch(() => ({ items: [] })),

    /**
     * Obtiene el historial de trazabilidad de cambios de estado del PEA o documento.
     */
    getTraceability: (projectUuid: string): Promise<TraceabilityItemDto[]> => {
        const url = projectUuid.includes("-")
            ? `/pea/uuid/${encodeURIComponent(projectUuid)}/trazabilidad`
            : `/pea/${encodeURIComponent(projectUuid)}/trazabilidad`;
        return api.get<TraceabilityItemDto[]>(url)
            .then(r => r.data || [])
            .catch(() => []);
    },

    /**
     * Registra un evento o cambio relevante en el historial del documento.
     */
    recordEvent: (projectUuid: string, accion: string, detalle?: string): Promise<any> => {
        const url = projectUuid.includes("-")
            ? `/pea/uuid/${encodeURIComponent(projectUuid)}/trazabilidad`
            : `/pea/${encodeURIComponent(projectUuid)}/trazabilidad`;
        return api.post(url, { accion, detalle }).catch(() => null);
    },

    /**
     * Ejecuta una transición de estado del proyecto curricular con observaciones y plazo opcional.
     */
    transitionState: (projectUuid: string, newState: string, observation?: string, _fechaLimite?: string): Promise<any> => {
        const url = projectUuid.includes('-')
            ? `/pea/uuid/${encodeURIComponent(projectUuid)}/estado`
            : `/pea/${encodeURIComponent(projectUuid)}/estado`;
        return api.patch(url, {
            nuevo_estado: newState,
            motivo: observation || ''
        }).then(r => r.data);
    },

    /**
     * Obtiene las carreras asociadas al docente autenticado.
     */
    getDocenteCarreras: (): Promise<DocenteCarreraDto[]> =>
        api.get<DocenteCarreraDto[]>('/catalogs/mi-carrera').then(r => r.data || []),

    /**
     * Obtiene todas las carreras autorizadas del instituto desde el SSOT cacheado.
     */
    getCarrerasInstitucionales: (): Promise<DocenteCarreraDto[]> =>
        fetchCarrerasSsot().then(list =>
            list.map(c => ({
                idCarrera: c.id_carrera,
                id_carrera: c.id_carrera,
                carrera1: c.nombre,
                nombre: c.nombre
            }))
        ),

    /**
     * Obtiene la nómina de proyectos curriculares (PEAs institucionales).
     * Opcionalmente filtra para retornar únicamente los instrumentos enviados a revisión.
     */
    getAllProjects: (options?: { soloEnviados?: boolean }): Promise<any[]> =>
        api.get<any[]>('/pea/bandeja')
            .then(r => {
                const list = Array.isArray(r.data) ? r.data : [];
                const filtered = options?.soloEnviados
                    ? list.filter((p: any) => !isPeaBorrador(p.estado) && p.estado !== 'NoIniciado' && p.estado !== '')
                    : list;
                return filtered.map((p: any) => ({
                    uuid: p.uuid,
                    titulo: p.nombre_asignatura,
                    title: p.nombre_asignatura,
                    codigo_institucional: p.codigo_asignatura,
                    carrera: p.nombre_carrera,
                    director_nombre: p.nombre_docente_elaborador,
                    estado: p.estado,
                    status: p.estado,
                    fecha_modificacion: p.fecha_modificacion,
                    template_code: 'PEA_OFICIAL'
                }));
            })
            .catch(() => []),

    /**
     * Obtiene los instrumentos PEA vinculados al docente autenticado.
     */
    getMyProjects: (): Promise<any[]> =>
        api.get<any[]>('/docente-asignaturas/mis-materias')
            .then(r => {
                const list = Array.isArray(r.data) ? r.data : [];
                return list
                    .filter((m: any) => !m.es_extracurricular)
                    .map((m: any) => ({
                        uuid: m.uuid_pea || String(m.id_pea || m.id_asignacion),
                        titulo: m.nombre_asignatura,
                        title: m.nombre_asignatura,
                        codigo_institucional: m.codigo_asignatura,
                        carrera: m.nombre_carrera,
                        estado: m.estado_pea === 'NoAplica' ? 'Borrador' : (m.estado_pea || 'Borrador'),
                        status: m.estado_pea === 'NoAplica' ? 'Borrador' : (m.estado_pea || 'Borrador'),
                        fecha_modificacion: m.fecha_modificacion,
                        template_code: 'PEA_OFICIAL'
                    }));
            })
            .catch(() => []),

    /**
     * Genera un PDF de previsualización de borrador o consolidado del documento curricular.
     */
    generatePdf: (projectData: any, isDraft = true): Promise<Blob> =>
        api.post(`/documents/render?templateCode=PEA_OFICIAL&isDraft=${isDraft}`, projectData, { responseType: 'blob' })
            .then(r => new Blob([r.data])),

    /**
     * Obtiene las convocatorias curriculares e institucionales registradas.
     */
    getConvocatorias: (): Promise<PeriodoAcademicoDto[]> =>
        getPeriodosAcademicos({ force: true }),
};

export default curriculumProjectService;
