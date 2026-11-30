import api from '../api/axios_config';

// =============================================================================
// TIPOS — GESTIÓN CURRICULAR DE CARRERA
// =============================================================================

export type NivelAporteTributacion = 'Introductorio' | 'Medio' | 'Avanzado';

export interface MallaCarreraDto {
    id_malla: number;
    id_carrera: number;
    descripcion: string;
    vigencia?: number | null;
    activa: boolean;
    total_asignaturas: number;
    tiene_perfil_egreso: boolean;
    total_rdas: number;
}

export interface CarreraGestionableDto {
    id_carrera: number;
    nombre_carrera: string;
    alias_carrera?: string | null;
    codigo_carrera?: string | null;
    coordinador_nombre?: string | null;
    mallas: MallaCarreraDto[];
}

export interface TipoAsignaturaOpcionDto {
    id_tipo_asignatura: number;
    nombre: string;
}

export interface PrerequisitoMallaItemDto {
    id_asignatura: number;
    codigo?: string | null;
    nombre_asignatura: string;
}

export interface AsignaturaMallaCurricularDto {
    id_asignatura: number;
    id_detalle_malla: number;
    codigo?: string | null;
    nombre_asignatura: string;
    id_nivel: number;
    semestre: string;
    creditos: number;
    horas: number;
    horas_docente: number;
    horas_practico_experimental: number;
    horas_autonomas: number;
    id_tipo_asignatura: number;
    unidad_organizacion?: string | null;
    prerrequisitos: PrerequisitoMallaItemDto[];
}

export interface PerfilEgresoResultadoItem {
    id_resultado_perfil: number;
    uuid: string;
    id_perfil_egreso: number;
    codigo: string;
    descripcion: string;
    orden: number;
}

export interface PerfilEgresoCarreraDto {
    id_perfil_egreso: number;
    uuid: string;
    id_carrera: number;
    nombre_carrera?: string;
    id_malla: number;
    version: string;
    descripcion_general: string;
    activo: boolean;
    resultados: PerfilEgresoResultadoItem[];
}

export interface TributacionRelacionDto {
    id_relacion: number;
    id_asignatura: number;
    nombre_asignatura?: string;
    id_malla: number;
    id_resultado_perfil: number;
    codigo_rda_perfil: string;
    descripcion_rda_perfil: string;
    nivel_aporte: NivelAporteTributacion;
}

export interface ModalidadCarreraOpcionDto {
    id_modalidad: number;
    nombre: string;
    sufijo?: string | null;
    activa: boolean;
}

export interface DatosSigafiCarreraDto {
    codigo_cases?: string | null;
    alias_carrera?: string | null;
    numero_creditos?: number | null;
    director_carrera?: string | null;
    modalidades_activas: string[];
    modalidades_catalogo: ModalidadCarreraOpcionDto[];
}

export interface ActualizarDatosSigafiPayload {
    id_carrera: number;
    codigo_cases?: string | null;
    alias_carrera?: string | null;
    numero_creditos?: number | null;
    director_carrera?: string | null;
    modalidades_ids: number[];
}

export interface GobernanzaCarreraResumenDto {
    id_carrera: number;
    nombre_carrera: string;
    codigo_carrera?: string | null;
    id_malla: number;
    descripcion_malla: string;
    datos_sigafi?: DatosSigafiCarreraDto;
    perfil_egreso: PerfilEgresoCarreraDto | null;
    asignaturas: AsignaturaMallaCurricularDto[];
    tipos_asignatura_catalogo?: TipoAsignaturaOpcionDto[];
    tributaciones: TributacionRelacionDto[];
}

export interface RdaOficialPeaItem {
    id_resultado_perfil: number;
    codigo: string;
    descripcion: string;
    orden: number;
    tributa_asignatura: boolean;
    nivel_aporte?: NivelAporteTributacion | null;
}

export interface RdasOficialesPeaResponse {
    id_carrera: number;
    nombre_carrera: string;
    id_malla: number;
    descripcion_perfil_egreso?: string | null;
    resultados: RdaOficialPeaItem[];
}

// =============================================================================
// PAYLOADS DE ESCRITURA
// =============================================================================

export interface GuardarPerfilEgresoPayload {
    id_carrera: number;
    id_malla: number;
    version: string;
    descripcion_general: string;
    activo?: boolean;
}

export interface GuardarResultadoPerfilPayload {
    id_resultado_perfil?: number | null;
    codigo: string;
    descripcion: string;
    orden: number;
}

export interface ToggleTributacionCellPayload {
    id_carrera: number;
    id_malla: number;
    id_asignatura: number;
    id_resultado_perfil: number;
    nivel_aporte: NivelAporteTributacion | null;
}

// =============================================================================
// NORMALIZADORES DEFENSIVOS (snake_case / camelCase)
// =============================================================================

const mapMalla = (raw: Record<string, unknown>): MallaCarreraDto => ({
    id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
    id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? 0),
    descripcion: String(raw.descripcion ?? ''),
    vigencia: raw.vigencia != null ? Number(raw.vigencia) : null,
    activa: Boolean(raw.activa),
    total_asignaturas: Number(raw.total_asignaturas ?? raw.totalAsignaturas ?? 0),
    tiene_perfil_egreso: Boolean(raw.tiene_perfil_egreso ?? raw.tienePerfilEgreso),
    total_rdas: Number(raw.total_rdas ?? raw.totalRdas ?? 0)
});

const mapCarreraGestionable = (raw: Record<string, unknown>): CarreraGestionableDto => ({
    id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? 0),
    nombre_carrera: String(raw.nombre_carrera ?? raw.nombreCarrera ?? ''),
    alias_carrera: (raw.alias_carrera ?? raw.aliasCarrera ?? null) as string | null,
    codigo_carrera: (raw.codigo_carrera ?? raw.codigoCarrera ?? null) as string | null,
    coordinador_nombre: (raw.coordinador_nombre ?? raw.coordinadorNombre ?? null) as string | null,
    mallas: Array.isArray(raw.mallas)
        ? (raw.mallas as Record<string, unknown>[]).map(mapMalla)
        : []
});

const mapResultado = (raw: Record<string, unknown>): PerfilEgresoResultadoItem => ({
    id_resultado_perfil: Number(raw.id_resultado_perfil ?? raw.idResultadoPerfil ?? 0),
    uuid: String(raw.uuid ?? ''),
    id_perfil_egreso: Number(raw.id_perfil_egreso ?? raw.idPerfilEgreso ?? 0),
    codigo: String(raw.codigo ?? ''),
    descripcion: String(raw.descripcion ?? ''),
    orden: Number(raw.orden ?? 1)
});

const mapPerfil = (raw: Record<string, unknown> | null | undefined): PerfilEgresoCarreraDto | null => {
    if (!raw) return null;
    return {
        id_perfil_egreso: Number(raw.id_perfil_egreso ?? raw.idPerfilEgreso ?? 0),
        uuid: String(raw.uuid ?? ''),
        id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? 0),
        nombre_carrera: String(raw.nombre_carrera ?? raw.nombreCarrera ?? ''),
        id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
        version: String(raw.version ?? '1.0'),
        descripcion_general: String(raw.descripcion_general ?? raw.descripcionGeneral ?? ''),
        activo: Boolean(raw.activo ?? true),
        resultados: Array.isArray(raw.resultados)
            ? (raw.resultados as Record<string, unknown>[]).map(mapResultado)
            : []
    };
};

const mapTributacion = (raw: Record<string, unknown>): TributacionRelacionDto => ({
    id_relacion: Number(raw.id_relacion ?? raw.idRelacion ?? 0),
    id_asignatura: Number(raw.id_asignatura ?? raw.idAsignatura ?? 0),
    nombre_asignatura: String(raw.nombre_asignatura ?? raw.nombreAsignatura ?? ''),
    id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
    id_resultado_perfil: Number(raw.id_resultado_perfil ?? raw.idResultadoPerfil ?? 0),
    codigo_rda_perfil: String(raw.codigo_rda_perfil ?? raw.codigoRdaPerfil ?? ''),
    descripcion_rda_perfil: String(raw.descripcion_rda_perfil ?? raw.descripcionRdaPerfil ?? ''),
    nivel_aporte: String(raw.nivel_aporte ?? raw.nivelAporte ?? 'Medio') as NivelAporteTributacion
});

const mapAsignatura = (raw: Record<string, unknown>): AsignaturaMallaCurricularDto => ({
    id_asignatura: Number(raw.id_asignatura ?? raw.idAsignatura ?? 0),
    id_detalle_malla: Number(raw.id_detalle_malla ?? raw.idDetalleMalla ?? 0),
    codigo: (raw.codigo ?? null) as string | null,
    nombre_asignatura: String(raw.nombre_asignatura ?? raw.nombreAsignatura ?? ''),
    id_nivel: Number(raw.id_nivel ?? raw.idNivel ?? 0),
    semestre: String(raw.semestre ?? ''),
    creditos: Number(raw.creditos ?? 0),
    horas: Number(raw.horas ?? 0),
    horas_docente: Number(raw.horas_docente ?? raw.horasDocente ?? 0),
    horas_practico_experimental: Number(raw.horas_practico_experimental ?? raw.horasPracticoExperimental ?? 0),
    horas_autonomas: Number(raw.horas_autonomas ?? raw.horasAutonomas ?? 0),
    id_tipo_asignatura: Number(raw.id_tipo_asignatura ?? raw.idTipoAsignatura ?? 0),
    unidad_organizacion: (raw.unidad_organizacion ?? raw.unidadOrganizacion ?? null) as string | null,
    prerrequisitos: Array.isArray(raw.prerrequisitos)
        ? (raw.prerrequisitos as Record<string, unknown>[]).map(p => ({
              id_asignatura: Number(p.id_asignatura ?? p.idAsignatura ?? 0),
              codigo: (p.codigo ?? null) as string | null,
              nombre_asignatura: String(p.nombre_asignatura ?? p.nombreAsignatura ?? '')
          }))
        : []
});

// =============================================================================
// FACHADA REST
// =============================================================================

export const carreraCurricularService = {
    async getMisCarrerasGestionables(): Promise<CarreraGestionableDto[]> {
        const res = await api.get('/carrera-curricular/mis-carreras');
        return Array.isArray(res.data)
            ? (res.data as Record<string, unknown>[]).map(mapCarreraGestionable)
            : [];
    },

    async getResumenCarrera(idCarrera: number, idMalla?: number): Promise<GobernanzaCarreraResumenDto> {
        const res = await api.get(`/carrera-curricular/${idCarrera}/resumen`, {
            params: idMalla ? { idMalla } : undefined
        });
        const raw = res.data as Record<string, unknown>;
        const rawSigafi = (raw.datos_sigafi ?? raw.datosSigafi) as Record<string, unknown> | undefined;
        return {
            id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? idCarrera),
            nombre_carrera: String(raw.nombre_carrera ?? raw.nombreCarrera ?? ''),
            codigo_carrera: (raw.codigo_carrera ?? raw.codigoCarrera ?? null) as string | null,
            id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
            descripcion_malla: String(raw.descripcion_malla ?? raw.descripcionMalla ?? ''),
            datos_sigafi: rawSigafi
                ? {
                      codigo_cases: (rawSigafi.codigo_cases ?? rawSigafi.codigoCases ?? null) as string | null,
                      alias_carrera: (rawSigafi.alias_carrera ?? rawSigafi.aliasCarrera ?? null) as string | null,
                      numero_creditos:
                          rawSigafi.numero_creditos != null
                              ? Number(rawSigafi.numero_creditos)
                              : rawSigafi.numeroCreditos != null
                              ? Number(rawSigafi.numeroCreditos)
                              : null,
                      director_carrera: (rawSigafi.director_carrera ?? rawSigafi.directorCarrera ?? null) as string | null,
                      modalidades_activas: Array.isArray(rawSigafi.modalidades_activas ?? rawSigafi.modalidadesActivas)
                          ? ((rawSigafi.modalidades_activas ?? rawSigafi.modalidadesActivas) as unknown[]).map(String)
                          : [],
                      modalidades_catalogo: Array.isArray(rawSigafi.modalidades_catalogo ?? rawSigafi.modalidadesCatalogo)
                          ? ((rawSigafi.modalidades_catalogo ?? rawSigafi.modalidadesCatalogo) as Record<string, unknown>[]).map(m => ({
                                id_modalidad: Number(m.id_modalidad ?? m.idModalidad ?? 0),
                                nombre: String(m.nombre ?? ''),
                                sufijo: (m.sufijo ?? null) as string | null,
                                activa: Boolean(m.activa)
                            }))
                          : []
                  }
                : undefined,
            perfil_egreso: mapPerfil((raw.perfil_egreso ?? raw.perfilEgreso) as Record<string, unknown> | null),
            asignaturas: Array.isArray(raw.asignaturas)
                ? (raw.asignaturas as Record<string, unknown>[]).map(mapAsignatura)
                : [],
            tipos_asignatura_catalogo: Array.isArray(raw.tipos_asignatura_catalogo ?? raw.tiposAsignaturaCatalogo)
                ? ((raw.tipos_asignatura_catalogo ?? raw.tiposAsignaturaCatalogo) as Record<string, unknown>[]).map(t => ({
                      id_tipo_asignatura: Number(t.id_tipo_asignatura ?? t.idTipoAsignatura ?? 0),
                      nombre: String(t.nombre ?? '')
                  }))
                : [],
            tributaciones: Array.isArray(raw.tributaciones)
                ? (raw.tributaciones as Record<string, unknown>[]).map(mapTributacion)
                : []
        };
    },

    async guardarPerfilEgreso(payload: GuardarPerfilEgresoPayload): Promise<PerfilEgresoCarreraDto> {
        const res = await api.put('/carrera-curricular/perfil-egreso', {
            id_carrera: payload.id_carrera,
            id_malla: payload.id_malla,
            version: payload.version,
            descripcion_general: payload.descripcion_general,
            activo: payload.activo ?? true
        });
        return mapPerfil(res.data as Record<string, unknown>)!;
    },

    async guardarResultadoPerfil(
        idCarrera: number,
        idMalla: number,
        payload: GuardarResultadoPerfilPayload
    ): Promise<PerfilEgresoResultadoItem> {
        const res = await api.post(`/carrera-curricular/${idCarrera}/mallas/${idMalla}/rdas`, {
            id_resultado_perfil: payload.id_resultado_perfil ?? null,
            codigo: payload.codigo,
            descripcion: payload.descripcion,
            orden: payload.orden
        });
        return mapResultado(res.data as Record<string, unknown>);
    },

    async eliminarResultadoPerfil(idResultadoPerfil: number): Promise<void> {
        await api.delete(`/carrera-curricular/rdas/${idResultadoPerfil}`);
    },

    async reordenarResultadosPerfil(
        idCarrera: number,
        idMalla: number,
        idsOrdenados: number[]
    ): Promise<PerfilEgresoResultadoItem[]> {
        const res = await api.put(`/carrera-curricular/${idCarrera}/mallas/${idMalla}/rdas/reordenar`, {
            ids_ordenados: idsOrdenados
        });
        return Array.isArray(res.data)
            ? (res.data as Record<string, unknown>[]).map(mapResultado)
            : [];
    },

    async actualizarDatosSigafi(payload: ActualizarDatosSigafiPayload): Promise<DatosSigafiCarreraDto> {
        const res = await api.put('/carrera-curricular/datos-sigafi', {
            id_carrera: payload.id_carrera,
            codigo_cases: payload.codigo_cases || null,
            alias_carrera: payload.alias_carrera || null,
            numero_creditos: payload.numero_creditos ?? null,
            director_carrera: payload.director_carrera || null,
            modalidades_ids: payload.modalidades_ids
        });
        const rawSigafi = res.data as Record<string, unknown>;
        return {
            codigo_cases: (rawSigafi.codigo_cases ?? rawSigafi.codigoCases ?? null) as string | null,
            alias_carrera: (rawSigafi.alias_carrera ?? rawSigafi.aliasCarrera ?? null) as string | null,
            numero_creditos:
                rawSigafi.numero_creditos != null
                    ? Number(rawSigafi.numero_creditos)
                    : rawSigafi.numeroCreditos != null
                    ? Number(rawSigafi.numeroCreditos)
                    : null,
            director_carrera: (rawSigafi.director_carrera ?? rawSigafi.directorCarrera ?? null) as string | null,
            modalidades_activas: Array.isArray(rawSigafi.modalidades_activas ?? rawSigafi.modalidadesActivas)
                ? ((rawSigafi.modalidades_activas ?? rawSigafi.modalidadesActivas) as unknown[]).map(String)
                : [],
            modalidades_catalogo: Array.isArray(rawSigafi.modalidades_catalogo ?? rawSigafi.modalidadesCatalogo)
                ? ((rawSigafi.modalidades_catalogo ?? rawSigafi.modalidadesCatalogo) as Record<string, unknown>[]).map(m => ({
                      id_modalidad: Number(m.id_modalidad ?? m.idModalidad ?? 0),
                      nombre: String(m.nombre ?? ''),
                      sufijo: (m.sufijo ?? null) as string | null,
                      activa: Boolean(m.activa)
                  }))
                : []
        };
    },

    async actualizarMateriaMallaSigafi(payload: {
        id_carrera: number;
        id_malla: number;
        id_detalle_malla: number;
        codigo_asignatura?: string | null;
        id_tipo_asignatura: number;
        horas_docente: number;
        horas_practico_experimental: number;
        prerrequisitos_ids: number[];
    }): Promise<AsignaturaMallaCurricularDto> {
        const res = await api.put('/carrera-curricular/materia-sigafi', {
            id_carrera: payload.id_carrera,
            id_malla: payload.id_malla,
            id_detalle_malla: payload.id_detalle_malla,
            codigo_asignatura: payload.codigo_asignatura || null,
            id_tipo_asignatura: payload.id_tipo_asignatura,
            horas_docente: payload.horas_docente,
            horas_practico_experimental: payload.horas_practico_experimental,
            prerrequisitos_ids: payload.prerrequisitos_ids
        });
        return mapAsignatura(res.data as Record<string, unknown>);
    },

    async toggleTributacionCelda(
        payload: ToggleTributacionCellPayload
    ): Promise<{ activo: boolean; relacion: TributacionRelacionDto | null }> {
        const res = await api.put('/carrera-curricular/tributacion/celda', {
            id_carrera: payload.id_carrera,
            id_malla: payload.id_malla,
            id_asignatura: payload.id_asignatura,
            id_resultado_perfil: payload.id_resultado_perfil,
            nivel_aporte: payload.nivel_aporte
        });
        const raw = res.data as Record<string, unknown>;
        return {
            activo: Boolean(raw.activo),
            relacion: raw.relacion ? mapTributacion(raw.relacion as Record<string, unknown>) : null
        };
    },

    async guardarTributacionAsignatura(payload: {
        id_carrera: number;
        id_malla: number;
        id_asignatura: number;
        items: Array<{ id_resultado_perfil: number; nivel_aporte: NivelAporteTributacion }>;
    }): Promise<TributacionRelacionDto[]> {
        const res = await api.put('/carrera-curricular/tributacion/asignatura', {
            id_carrera: payload.id_carrera,
            id_malla: payload.id_malla,
            id_asignatura: payload.id_asignatura,
            items: payload.items.map(i => ({
                id_resultado_perfil: i.id_resultado_perfil,
                nivel_aporte: i.nivel_aporte
            }))
        });
        return Array.isArray(res.data)
            ? (res.data as Record<string, unknown>[]).map(mapTributacion)
            : [];
    },

    async getRdasOficialesParaPea(
        idCarrera: number,
        idMalla?: number | null,
        idAsignatura?: number | null
    ): Promise<RdasOficialesPeaResponse | null> {
        try {
            const params: Record<string, number> = { idCarrera };
            if (idMalla && idMalla > 0) params.idMalla = idMalla;
            if (idAsignatura && idAsignatura > 0) params.idAsignatura = idAsignatura;

            const res = await api.get('/carrera-curricular/pea-rdas', { params });
            const raw = res.data as Record<string, unknown>;
            if (!raw) return null;

            return {
                id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? idCarrera),
                nombre_carrera: String(raw.nombre_carrera ?? raw.nombreCarrera ?? ''),
                id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
                descripcion_perfil_egreso: (raw.descripcion_perfil_egreso ?? raw.descripcionPerfilEgreso ?? null) as string | null,
                resultados: Array.isArray(raw.resultados)
                    ? (raw.resultados as Record<string, unknown>[]).map(r => ({
                          id_resultado_perfil: Number(r.id_resultado_perfil ?? r.idResultadoPerfil ?? 0),
                          codigo: String(r.codigo ?? ''),
                          descripcion: String(r.descripcion ?? ''),
                          orden: Number(r.orden ?? 1),
                          tributa_asignatura: Boolean(r.tributa_asignatura ?? r.tributaAsignatura),
                          nivel_aporte: (r.nivel_aporte ?? r.nivelAporte ?? null) as NivelAporteTributacion | null
                      }))
                    : []
            };
        } catch {
            return null;
        }
    }
};
