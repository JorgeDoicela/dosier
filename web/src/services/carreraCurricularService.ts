import api from '../api/axios_config';
import { invalidateCarrerasCache } from './carrerasService';

// =============================================================================
// TIPOS — GESTIÓN CURRICULAR DE CARRERA
// =============================================================================

export interface MallaCarreraDto {
    id_malla: number;
    id_carrera: number;
    descripcion: string;
    vigencia?: number | null;
    creditos_minimo?: number | null;
    creditos_maximo?: number | null;
    id_modalidad?: number | null;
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
    activa: boolean;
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
    descripcion_general: string;
    activo: boolean;
    resultados: PerfilEgresoResultadoItem[];
}

export interface ModalidadCarreraOpcionDto {
    id_modalidad: number;
    nombre: string;
    sufijo?: string | null;
    activa: boolean;
}

export interface DatosSigafiCarreraDto {
    nombre_carrera?: string;
    activa: boolean;
    codigo_cases?: string | null;
    alias_carrera?: string | null;
    numero_creditos?: number | null;
    director_carrera?: string | null;
    modalidades_activas: string[];
    modalidades_catalogo: ModalidadCarreraOpcionDto[];
}

export interface CrearCarreraSigafiPayload {
    nombre_carrera: string;
    alias_carrera: string;
    codigo_cases?: string | null;
    numero_creditos?: number | null;
    director_carrera?: string | null;
    modalidades_ids: number[];
    numero_niveles: number;
    crear_malla_inicial: boolean;
    descripcion_malla_inicial?: string | null;
    vigencia_malla_inicial?: number | null;
}

export interface CrearMallaSigafiPayload {
    descripcion: string;
    vigencia?: number | null;
    creditos_minimo?: number | null;
    creditos_maximo?: number | null;
    id_modalidad?: number | null;
    activar_como_vigente: boolean;
    id_malla_origen_clonar?: number | null;
}

export interface ActualizarMallaSigafiPayload {
    descripcion: string;
    vigencia?: number | null;
    creditos_minimo?: number | null;
    creditos_maximo?: number | null;
    id_modalidad?: number | null;
}

export interface NivelCarreraOpcionDto {
    id_nivel: number;
    nombre: string;
    alias_curso?: string | null;
    orden: number;
}

export interface AsignaturaCatalogoItemDto {
    id_asignatura: number;
    codigo?: string | null;
    nombre_asignatura: string;
}

export interface CatalogosMallaCarreraDto {
    niveles: NivelCarreraOpcionDto[];
    tipos_asignatura: TipoAsignaturaOpcionDto[];
    asignaturas_catalogo: AsignaturaCatalogoItemDto[];
}

export interface AgregarMateriaMallaSigafiPayload {
    id_asignatura_existente?: number | null;
    nombre_asignatura?: string | null;
    codigo_asignatura?: string | null;
    id_nivel: number;
    id_tipo_asignatura: number;
    creditos: number;
    horas: number;
    horas_docente: number;
    horas_practico_experimental: number;
    prerrequisitos_ids: number[];
}

export interface ActualizarDatosSigafiPayload {
    id_carrera: number;
    nombre_carrera?: string | null;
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
    coordinador_actual?: CoordinadorCarreraActualDto | null;
    datos_sigafi?: DatosSigafiCarreraDto;
    perfil_egreso: PerfilEgresoCarreraDto | null;
    asignaturas: AsignaturaMallaCurricularDto[];
    tipos_asignatura_catalogo?: TipoAsignaturaOpcionDto[];
    niveles_catalogo?: NivelCarreraOpcionDto[];
}

export interface CandidatoCoordinadorDto {
    id_sigafi: string;
    nombre_completo: string;
    email_institucional?: string | null;
    carreras_actuales: string[];
    cargos_actuales: string[];
}

export interface CoordinadorCarreraActualDto {
    id_autoridad: number;
    id_sigafi: string;
    nombre_completo: string;
    fecha_designacion: string;
}

export type CargoCurricularTipo = 'RECTOR' | 'VICERRECTOR' | 'COORD_ACADEMICO' | 'COORD_CARRERA';

export interface AutoridadPeriodoItemDto {
    id_autoridad: number;
    id_sigafi: string;
    nombre_completo: string;
    cargo_curricular: CargoCurricularTipo | string;
    id_carrera?: number | null;
    id_periodo?: string | null;
    fecha_designacion: string;
    es_heredada: boolean;
}

export interface CoordinadorCarreraPeriodoItemDto {
    id_carrera: number;
    nombre_carrera: string;
    alias_carrera?: string | null;
    codigo_carrera?: string | null;
    autoridad: AutoridadPeriodoItemDto | null;
}

export interface AutoridadesPeriodoResumenDto {
    id_periodo: string;
    detalle_periodo: string;
    es_periodo_activo: boolean;
    tiene_configuracion_propia: boolean;
    total_configuradas_periodo: number;
    rector: AutoridadPeriodoItemDto | null;
    vicerrector: AutoridadPeriodoItemDto | null;
    coordinador_academico: AutoridadPeriodoItemDto | null;
    coordinadores_carrera: CoordinadorCarreraPeriodoItemDto[];
}

export interface DesignarAutoridadPeriodoPayload {
    id_periodo?: string | null;
    cargo_curricular: CargoCurricularTipo;
    id_carrera?: number | null;
    id_sigafi: string;
    nombre_completo?: string | null;
    confirmar_reemplazo_propio?: boolean;
}

export interface ClonarAutoridadesPeriodoPayload {
    id_periodo_origen: string;
    id_periodo_destino: string;
    sobrescribir_existentes: boolean;
    confirmar_reemplazo_propio?: boolean;
}

export interface ClonarAutoridadesPeriodoResultDto {
    id_periodo_origen: string;
    id_periodo_destino: string;
    total_copiadas: number;
    total_omitidas: number;
    sincronizo_rbac: boolean;
}

export interface RdaOficialPeaItem {
    id_resultado_perfil: number;
    codigo: string;
    descripcion: string;
    orden: number;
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
    descripcion_general: string;
    activo?: boolean;
}

export interface GuardarResultadoPerfilPayload {
    id_resultado_perfil?: number | null;
    codigo: string;
    descripcion: string;
    orden: number;
}

// =============================================================================
// NORMALIZADORES DEFENSIVOS (snake_case / camelCase)
// =============================================================================

const mapMalla = (raw: Record<string, unknown>): MallaCarreraDto => ({
    id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
    id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? 0),
    descripcion: String(raw.descripcion ?? ''),
    vigencia: raw.vigencia != null ? Number(raw.vigencia) : null,
    creditos_minimo:
        raw.creditos_minimo != null
            ? Number(raw.creditos_minimo)
            : raw.creditosMinimo != null
            ? Number(raw.creditosMinimo)
            : null,
    creditos_maximo:
        raw.creditos_maximo != null
            ? Number(raw.creditos_maximo)
            : raw.creditosMaximo != null
            ? Number(raw.creditosMaximo)
            : null,
    id_modalidad:
        raw.id_modalidad != null
            ? Number(raw.id_modalidad)
            : raw.idModalidad != null
            ? Number(raw.idModalidad)
            : null,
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
    activa: raw.activa !== undefined && raw.activa !== null ? Boolean(raw.activa) : true,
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
        descripcion_general: String(raw.descripcion_general ?? raw.descripcionGeneral ?? ''),
        activo: Boolean(raw.activo ?? true),
        resultados: Array.isArray(raw.resultados)
            ? (raw.resultados as Record<string, unknown>[]).map(mapResultado)
            : []
    };
};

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

const mapAutoridadPeriodoItem = (
    raw: Record<string, unknown> | null | undefined
): AutoridadPeriodoItemDto | null => {
    if (!raw) return null;
    return {
        id_autoridad: Number(raw.id_autoridad ?? raw.idAutoridad ?? 0),
        id_sigafi: String(raw.id_sigafi ?? raw.idSigafi ?? ''),
        nombre_completo: String(raw.nombre_completo ?? raw.nombreCompleto ?? ''),
        cargo_curricular: String(raw.cargo_curricular ?? raw.cargoCurricular ?? ''),
        id_carrera:
            raw.id_carrera != null
                ? Number(raw.id_carrera)
                : raw.idCarrera != null
                ? Number(raw.idCarrera)
                : null,
        id_periodo: (raw.id_periodo ?? raw.idPeriodo ?? null) as string | null,
        fecha_designacion: String(raw.fecha_designacion ?? raw.fechaDesignacion ?? ''),
        es_heredada: Boolean(raw.es_heredada ?? raw.esHeredada)
    };
};

// =============================================================================
// FACHADA REST
// =============================================================================

export const carreraCurricularService = {
    async getMisCarrerasGestionables(incluirInactivas = false): Promise<CarreraGestionableDto[]> {
        const res = await api.get('/carrera-curricular/mis-carreras', {
            params: incluirInactivas ? { incluirInactivas: true } : undefined
        });
        return Array.isArray(res.data)
            ? (res.data as Record<string, unknown>[]).map(mapCarreraGestionable)
            : [];
    },

    async getCatalogoModalidades(): Promise<ModalidadCarreraOpcionDto[]> {
        const res = await api.get('/carrera-curricular/modalidades');
        return Array.isArray(res.data)
            ? (res.data as Record<string, unknown>[]).map(m => ({
                  id_modalidad: Number(m.id_modalidad ?? m.idModalidad ?? 0),
                  nombre: String(m.nombre ?? ''),
                  sufijo: (m.sufijo ?? null) as string | null,
                  activa: Boolean(m.activa)
              }))
            : [];
    },

    async crearCarreraSigafi(payload: CrearCarreraSigafiPayload): Promise<CarreraGestionableDto> {
        const res = await api.post('/carrera-curricular/carreras', {
            nombre_carrera: payload.nombre_carrera,
            alias_carrera: payload.alias_carrera,
            codigo_cases: payload.codigo_cases || null,
            numero_creditos: payload.numero_creditos ?? null,
            director_carrera: payload.director_carrera || null,
            modalidades_ids: payload.modalidades_ids,
            numero_niveles: payload.numero_niveles,
            crear_malla_inicial: payload.crear_malla_inicial,
            descripcion_malla_inicial: payload.descripcion_malla_inicial || null,
            vigencia_malla_inicial: payload.vigencia_malla_inicial ?? null
        });
        invalidateCarrerasCache();
        return mapCarreraGestionable(res.data as Record<string, unknown>);
    },

    async cambiarEstadoCarreraSigafi(idCarrera: number, activa: boolean): Promise<CarreraGestionableDto> {
        const res = await api.patch(`/carrera-curricular/${idCarrera}/estado`, { activa });
        invalidateCarrerasCache();
        return mapCarreraGestionable(res.data as Record<string, unknown>);
    },

    async crearMallaSigafi(idCarrera: number, payload: CrearMallaSigafiPayload): Promise<MallaCarreraDto> {
        const res = await api.post(`/carrera-curricular/${idCarrera}/mallas`, {
            descripcion: payload.descripcion,
            vigencia: payload.vigencia ?? null,
            creditos_minimo: payload.creditos_minimo ?? null,
            creditos_maximo: payload.creditos_maximo ?? null,
            id_modalidad: payload.id_modalidad ?? null,
            activar_como_vigente: payload.activar_como_vigente,
            id_malla_origen_clonar: payload.id_malla_origen_clonar ?? null
        });
        return mapMalla(res.data as Record<string, unknown>);
    },

    async actualizarMallaSigafi(
        idCarrera: number,
        idMalla: number,
        payload: ActualizarMallaSigafiPayload
    ): Promise<MallaCarreraDto> {
        const res = await api.put(`/carrera-curricular/${idCarrera}/mallas/${idMalla}`, {
            descripcion: payload.descripcion,
            vigencia: payload.vigencia ?? null,
            creditos_minimo: payload.creditos_minimo ?? null,
            creditos_maximo: payload.creditos_maximo ?? null,
            id_modalidad: payload.id_modalidad ?? null
        });
        return mapMalla(res.data as Record<string, unknown>);
    },

    async activarMallaSigafi(idCarrera: number, idMalla: number): Promise<MallaCarreraDto> {
        const res = await api.patch(`/carrera-curricular/${idCarrera}/mallas/${idMalla}/activar`);
        return mapMalla(res.data as Record<string, unknown>);
    },

    async getCatalogosMalla(idCarrera: number, q?: string): Promise<CatalogosMallaCarreraDto> {
        const res = await api.get(`/carrera-curricular/${idCarrera}/catalogos-malla`, {
            params: q && q.trim() ? { q: q.trim() } : undefined
        });
        const raw = res.data as Record<string, unknown>;
        return {
            niveles: Array.isArray(raw.niveles)
                ? (raw.niveles as Record<string, unknown>[]).map(n => ({
                      id_nivel: Number(n.id_nivel ?? n.idNivel ?? 0),
                      nombre: String(n.nombre ?? ''),
                      alias_curso: (n.alias_curso ?? n.aliasCurso ?? null) as string | null,
                      orden: Number(n.orden ?? 0)
                  }))
                : [],
            tipos_asignatura: Array.isArray(raw.tipos_asignatura ?? raw.tiposAsignatura)
                ? ((raw.tipos_asignatura ?? raw.tiposAsignatura) as Record<string, unknown>[]).map(t => ({
                      id_tipo_asignatura: Number(t.id_tipo_asignatura ?? t.idTipoAsignatura ?? 0),
                      nombre: String(t.nombre ?? '')
                  }))
                : [],
            asignaturas_catalogo: Array.isArray(raw.asignaturas_catalogo ?? raw.asignaturasCatalogo)
                ? ((raw.asignaturas_catalogo ?? raw.asignaturasCatalogo) as Record<string, unknown>[]).map(a => ({
                      id_asignatura: Number(a.id_asignatura ?? a.idAsignatura ?? 0),
                      codigo: (a.codigo ?? null) as string | null,
                      nombre_asignatura: String(a.nombre_asignatura ?? a.nombreAsignatura ?? '')
                  }))
                : []
        };
    },

    async agregarMateriaMallaSigafi(
        idCarrera: number,
        idMalla: number,
        payload: AgregarMateriaMallaSigafiPayload
    ): Promise<AsignaturaMallaCurricularDto> {
        const res = await api.post(`/carrera-curricular/${idCarrera}/mallas/${idMalla}/materias`, {
            id_asignatura_existente: payload.id_asignatura_existente ?? null,
            nombre_asignatura: payload.nombre_asignatura || null,
            codigo_asignatura: payload.codigo_asignatura || null,
            id_nivel: payload.id_nivel,
            id_tipo_asignatura: payload.id_tipo_asignatura,
            creditos: payload.creditos,
            horas: payload.horas,
            horas_docente: payload.horas_docente,
            horas_practico_experimental: payload.horas_practico_experimental,
            prerrequisitos_ids: payload.prerrequisitos_ids
        });
        return mapAsignatura(res.data as Record<string, unknown>);
    },

    async anularMateriaMallaSigafi(
        idCarrera: number,
        idMalla: number,
        idDetalleMalla: number
    ): Promise<void> {
        await api.delete(`/carrera-curricular/${idCarrera}/mallas/${idMalla}/materias/${idDetalleMalla}`);
    },

    async buscarCandidatosCoordinador(q?: string, idPeriodo?: string | null): Promise<CandidatoCoordinadorDto[]> {
        const params: Record<string, string> = {};
        if (q && q.trim()) params.q = q.trim();
        if (idPeriodo && idPeriodo.trim()) params.idPeriodo = idPeriodo.trim();

        const res = await api.get('/carrera-curricular/candidatos-coordinador', {
            params: Object.keys(params).length > 0 ? params : undefined
        });
        return Array.isArray(res.data)
            ? (res.data as Record<string, unknown>[]).map(c => ({
                  id_sigafi: String(c.id_sigafi ?? c.idSigafi ?? ''),
                  nombre_completo: String(c.nombre_completo ?? c.nombreCompleto ?? ''),
                  email_institucional: (c.email_institucional ?? c.emailInstitucional ?? null) as string | null,
                  carreras_actuales: Array.isArray(c.carreras_actuales ?? c.carrerasActuales)
                      ? ((c.carreras_actuales ?? c.carrerasActuales) as unknown[]).map(String)
                      : [],
                  cargos_actuales: Array.isArray(c.cargos_actuales ?? c.cargosActuales)
                      ? ((c.cargos_actuales ?? c.cargosActuales) as unknown[]).map(String)
                      : []
              }))
            : [];
    },

    async designarCoordinadorCarrera(
        idCarrera: number,
        payload: { id_sigafi: string; nombre_completo?: string | null; id_periodo?: string | null }
    ): Promise<CoordinadorCarreraActualDto> {
        const res = await api.put(`/carrera-curricular/${idCarrera}/coordinador`, {
            id_sigafi: payload.id_sigafi,
            nombre_completo: payload.nombre_completo || null,
            id_periodo: payload.id_periodo || null
        });
        const raw = res.data as Record<string, unknown>;
        return {
            id_autoridad: Number(raw.id_autoridad ?? raw.idAutoridad ?? 0),
            id_sigafi: String(raw.id_sigafi ?? raw.idSigafi ?? ''),
            nombre_completo: String(raw.nombre_completo ?? raw.nombreCompleto ?? ''),
            fecha_designacion: String(raw.fecha_designacion ?? raw.fechaDesignacion ?? '')
        };
    },

    async getAutoridadesPorPeriodo(idPeriodo?: string | null): Promise<AutoridadesPeriodoResumenDto> {
        const res = await api.get('/carrera-curricular/autoridades-periodo', {
            params: idPeriodo && idPeriodo.trim() ? { idPeriodo: idPeriodo.trim() } : undefined
        });
        const raw = res.data as Record<string, unknown>;
        const coordsRaw = (raw.coordinadores_carrera ?? raw.coordinadoresCarrera) as
            | Record<string, unknown>[]
            | undefined;

        return {
            id_periodo: String(raw.id_periodo ?? raw.idPeriodo ?? ''),
            detalle_periodo: String(raw.detalle_periodo ?? raw.detallePeriodo ?? ''),
            es_periodo_activo: Boolean(raw.es_periodo_activo ?? raw.esPeriodoActivo),
            tiene_configuracion_propia: Boolean(raw.tiene_configuracion_propia ?? raw.tieneConfiguracionPropia),
            total_configuradas_periodo: Number(raw.total_configuradas_periodo ?? raw.totalConfiguradasPeriodo ?? 0),
            rector: mapAutoridadPeriodoItem(
                (raw.rector ?? null) as Record<string, unknown> | null
            ),
            vicerrector: mapAutoridadPeriodoItem(
                (raw.vicerrector ?? null) as Record<string, unknown> | null
            ),
            coordinador_academico: mapAutoridadPeriodoItem(
                (raw.coordinador_academico ?? raw.coordinadorAcademico ?? null) as Record<string, unknown> | null
            ),
            coordinadores_carrera: Array.isArray(coordsRaw)
                ? coordsRaw.map(item => ({
                      id_carrera: Number(item.id_carrera ?? item.idCarrera ?? 0),
                      nombre_carrera: String(item.nombre_carrera ?? item.nombreCarrera ?? ''),
                      alias_carrera: (item.alias_carrera ?? item.aliasCarrera ?? null) as string | null,
                      codigo_carrera: (item.codigo_carrera ?? item.codigoCarrera ?? null) as string | null,
                      autoridad: mapAutoridadPeriodoItem(
                          (item.autoridad ?? null) as Record<string, unknown> | null
                      )
                  }))
                : []
        };
    },

    async designarAutoridadPeriodo(
        payload: DesignarAutoridadPeriodoPayload
    ): Promise<AutoridadPeriodoItemDto> {
        const res = await api.put('/carrera-curricular/autoridades-periodo', {
            id_periodo: payload.id_periodo || null,
            cargo_curricular: payload.cargo_curricular,
            id_carrera: payload.id_carrera ?? null,
            id_sigafi: payload.id_sigafi,
            nombre_completo: payload.nombre_completo || null,
            confirmar_reemplazo_propio: Boolean(payload.confirmar_reemplazo_propio)
        });
        return mapAutoridadPeriodoItem(res.data as Record<string, unknown>)!;
    },

    async clonarAutoridadesPeriodo(
        payload: ClonarAutoridadesPeriodoPayload
    ): Promise<ClonarAutoridadesPeriodoResultDto> {
        const res = await api.post('/carrera-curricular/autoridades-periodo/clonar', {
            id_periodo_origen: payload.id_periodo_origen,
            id_periodo_destino: payload.id_periodo_destino,
            sobrescribir_existentes: payload.sobrescribir_existentes,
            confirmar_reemplazo_propio: Boolean(payload.confirmar_reemplazo_propio)
        });
        const raw = res.data as Record<string, unknown>;
        return {
            id_periodo_origen: String(raw.id_periodo_origen ?? raw.idPeriodoOrigen ?? ''),
            id_periodo_destino: String(raw.id_periodo_destino ?? raw.idPeriodoDestino ?? ''),
            total_copiadas: Number(raw.total_copiadas ?? raw.totalCopiadas ?? 0),
            total_omitidas: Number(raw.total_omitidas ?? raw.totalOmitidas ?? 0),
            sincronizo_rbac: Boolean(raw.sincronizo_rbac ?? raw.sincronizoRbac)
        };
    },

    async getResumenCarrera(idCarrera: number, idMalla?: number): Promise<GobernanzaCarreraResumenDto> {
        const res = await api.get(`/carrera-curricular/${idCarrera}/resumen`, {
            params: idMalla ? { idMalla } : undefined
        });
        const raw = res.data as Record<string, unknown>;
        const rawSigafi = (raw.datos_sigafi ?? raw.datosSigafi) as Record<string, unknown> | undefined;
        const rawCoord = (raw.coordinador_actual ?? raw.coordinadorActual) as Record<string, unknown> | undefined;
        return {
            id_carrera: Number(raw.id_carrera ?? raw.idCarrera ?? idCarrera),
            nombre_carrera: String(raw.nombre_carrera ?? raw.nombreCarrera ?? ''),
            codigo_carrera: (raw.codigo_carrera ?? raw.codigoCarrera ?? null) as string | null,
            id_malla: Number(raw.id_malla ?? raw.idMalla ?? 0),
            descripcion_malla: String(raw.descripcion_malla ?? raw.descripcionMalla ?? ''),
            coordinador_actual: rawCoord
                ? {
                      id_autoridad: Number(rawCoord.id_autoridad ?? rawCoord.idAutoridad ?? 0),
                      id_sigafi: String(rawCoord.id_sigafi ?? rawCoord.idSigafi ?? ''),
                      nombre_completo: String(rawCoord.nombre_completo ?? rawCoord.nombreCompleto ?? ''),
                      fecha_designacion: String(rawCoord.fecha_designacion ?? rawCoord.fechaDesignacion ?? '')
                  }
                : null,
            datos_sigafi: rawSigafi
                ? {
                      nombre_carrera: (rawSigafi.nombre_carrera ?? rawSigafi.nombreCarrera ?? undefined) as string | undefined,
                      activa:
                          rawSigafi.activa !== undefined && rawSigafi.activa !== null
                              ? Boolean(rawSigafi.activa)
                              : true,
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
            niveles_catalogo: Array.isArray(raw.niveles_catalogo ?? raw.nivelesCatalogo)
                ? ((raw.niveles_catalogo ?? raw.nivelesCatalogo) as Record<string, unknown>[]).map(n => ({
                      id_nivel: Number(n.id_nivel ?? n.idNivel ?? 0),
                      nombre: String(n.nombre ?? ''),
                      alias_curso: (n.alias_curso ?? n.aliasCurso ?? null) as string | null,
                      orden: Number(n.orden ?? 0)
                  }))
                : []
        };
    },

    async guardarPerfilEgreso(payload: GuardarPerfilEgresoPayload): Promise<PerfilEgresoCarreraDto> {
        const res = await api.put('/carrera-curricular/perfil-egreso', {
            id_carrera: payload.id_carrera,
            id_malla: payload.id_malla,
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
            nombre_carrera: payload.nombre_carrera ?? undefined,
            codigo_cases: payload.codigo_cases || null,
            alias_carrera: payload.alias_carrera || null,
            numero_creditos: payload.numero_creditos ?? null,
            director_carrera: payload.director_carrera || null,
            modalidades_ids: payload.modalidades_ids
        });
        invalidateCarrerasCache();
        const rawSigafi = res.data as Record<string, unknown>;
        return {
            nombre_carrera: (rawSigafi.nombre_carrera ?? rawSigafi.nombreCarrera ?? undefined) as string | undefined,
            activa:
                rawSigafi.activa !== undefined && rawSigafi.activa !== null
                    ? Boolean(rawSigafi.activa)
                    : true,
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
        nombre_asignatura?: string | null;
        codigo_asignatura?: string | null;
        id_nivel?: number | null;
        id_tipo_asignatura: number;
        creditos?: number | null;
        horas?: number | null;
        horas_docente: number;
        horas_practico_experimental: number;
        prerrequisitos_ids: number[];
    }): Promise<AsignaturaMallaCurricularDto> {
        const res = await api.put('/carrera-curricular/materia-sigafi', {
            id_carrera: payload.id_carrera,
            id_malla: payload.id_malla,
            id_detalle_malla: payload.id_detalle_malla,
            nombre_asignatura: payload.nombre_asignatura ?? undefined,
            codigo_asignatura: payload.codigo_asignatura || null,
            id_nivel: payload.id_nivel ?? undefined,
            id_tipo_asignatura: payload.id_tipo_asignatura,
            creditos: payload.creditos ?? undefined,
            horas: payload.horas ?? undefined,
            horas_docente: payload.horas_docente,
            horas_practico_experimental: payload.horas_practico_experimental,
            prerrequisitos_ids: payload.prerrequisitos_ids
        });
        return mapAsignatura(res.data as Record<string, unknown>);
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
                          orden: Number(r.orden ?? 1)
                      }))
                    : []
            };
        } catch {
            return null;
        }
    }
};
