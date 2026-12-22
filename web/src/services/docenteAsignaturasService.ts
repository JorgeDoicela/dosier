import api from '../api/axios_config';
import {
    getPeriodosAcademicos,
    getPeriodoActivo,
    invalidatePeriodosCache,
    type PeriodoAcademicoDto
} from './periodosService';

export { getPeriodosAcademicos, getPeriodoActivo, invalidatePeriodosCache, type PeriodoAcademicoDto };

export interface DocenteAsignaturaDto {
    id_asignacion: number;
    id_asignatura: number;
    codigo_asignatura?: string;
    nombre_asignatura: string;

    id_carrera: number;
    codigo_carrera?: string;
    nombre_carrera: string;
    alias_carrera?: string;

    id_periodo: string;
    detalle_periodo?: string;

    id_modalidad: number;
    nombre_modalidad?: string;

    id_nivel: number;
    nombre_nivel?: string;
    paralelo: string;

    id_malla: number;
    id_detalle_malla: number;
    fuente_malla: string;

    // Distribución horaria y curricular
    horas_totales: number;
    horas_docencia: number;
    horas_practico_experimental: number;
    horas_autonomo: number;
    creditos: number;
    horas_semanales?: number;
    es_extracurricular?: boolean;
    unidad_organizacion_curricular?: string;

    // Prerrequisitos de la asignatura
    prerrequisitos: string[];

    // Estado del PEA oficial y expediente curricular de la asignatura
    estado_pea: 'NoIniciado' | 'Borrador' | 'EnRevision' | 'Observado' | 'Corregido' | 'RevisadoCoord' | 'RevisadoAcad' | 'Aprobado' | string;
    id_pea?: number;
    uuid_pea?: string;
    version_pea?: number;
    id_expediente?: number | null;

    // Métricas y estado agregado del portafolio documental completo de la asignatura
    estado_portafolio?: 'SinIniciar' | 'EnProgreso' | 'EnRevision' | 'Observado' | 'Aprobado' | 'NoAplica' | string;
    documentos_requeridos?: number;
    documentos_creados?: number;
    documentos_aprobados?: number;
    documentos_observados?: number;
    documentos_en_revision?: number;

    es_periodo_historico?: boolean;
    es_referencia_historica?: boolean;
    nombre_docente_titular?: string | null;

    advertencias_contexto: string[];
}

export interface AcademicContextDto {
    id_asignacion: number;
    id_profesor: string;
    id_periodo: string;
    id_carrera: number;
    nombre_carrera?: string;
    codigo_carrera?: string;
    id_malla: number;
    descripcion_malla?: string;
    id_detalle_malla: number;
    id_asignatura: number;
    codigo_asignatura?: string;
    nombre_asignatura?: string;
    id_nivel: number;
    nombre_nivel?: string;
    id_modalidad: number;
    nombre_modalidad?: string;
    id_seccion: number;
    nombre_seccion?: string;
    paralelo: string;
    horas_totales: number;
    horas_docencia: number;
    horas_practico_experimental: number;
    horas_autonomo: number;
    creditos: number;
    horas_semanales?: number;
    es_extracurricular?: boolean;
    unidad_organizacion_curricular?: string;
    modalidad_autorizada: boolean;
    fuente_malla: string;
    prerrequisitos: Array<{ id_asignatura: number; codigo?: string; asignatura?: string }>;
    advertencias: string[];
}

/**
 * Obtiene la lista de asignaturas asignadas al docente autenticado en el período indicado (o en el activo).
 */
export const getMisMaterias = async (periodoId?: string): Promise<DocenteAsignaturaDto[]> => {
    const params = periodoId ? { periodoId } : {};
    const res = await api.get('/docente-asignaturas/mis-materias', { params });
    return res.data || [];
};

export const getContextoAcademico = async (idAsignacion: number): Promise<AcademicContextDto> => {
    const res = await api.get(`/docente-asignaturas/contexto/${idAsignacion}`);
    return res.data;
};

export const docenteAsignaturasService = {
    getMisMaterias,
    getPeriodoActivo,
    getPeriodosAcademicos,
    invalidatePeriodosCache,
    getContextoAcademico
};

