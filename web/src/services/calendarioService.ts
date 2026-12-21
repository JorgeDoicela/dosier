import api from '../api/axios_config';
import { buildWorkspacePath } from '../core/documents/templateUrl';

// ─────────────────────────────────────────────────────────────
//  Tipos
// ─────────────────────────────────────────────────────────────

export interface CalendarioCarrera {
    id_carrera: number;
    nombre: string;
}

export interface CalendarioPlantilla {
    codigo: string;
    nombre: string;
    scope_type: string;
}

export interface CalendarioDocente {
    id_sigafi: string;
    nombre: string;
    id_carrera: number;
}

export interface CalendarioDestinatario {
    id_carrera: number | null;
    nombre_carrera: string | null;
    id_docente_sigafi: string | null;
    nombre_docente: string | null;
    fecha_limite_propia: string | null;
}

export interface CalendarioDestinatarioInput {
    id_carrera?: number | null;
    id_docente_sigafi?: string | null;
    fecha_limite_propia?: string | null;
}

export interface CalendarioCatalogo {
    id_periodo_activo: string | null;
    nombre_periodo_activo: string | null;
    plantillas: CalendarioPlantilla[];
    carreras: CalendarioCarrera[];
    docentes: CalendarioDocente[];
}

export interface CalendarioCumplimientoItem {
    clave: string;
    nombre: string;
    tipo: string;
    subtitulo: string | null;
    estado: string;
    total_esperado: number;
    total_entregados: number;
    total_en_progreso: number;
    total_pendientes: number;
    total_vencidos: number;
    fecha_limite: string | null;
}

export interface CalendarioCumplimiento {
    uuid_evento: string;
    titulo: string;
    codigo_plantilla: string | null;
    nombre_plantilla: string | null;
    fecha_limite: string;
    es_vencido: boolean;
    total_esperado: number;
    total_entregados: number;
    total_en_progreso: number;
    total_pendientes: number;
    total_vencidos: number;
    detalle: CalendarioCumplimientoItem[];
}

export interface DesglosarEventoRequest {
    titulo?: string | null;
    descripcion?: string | null;
    fecha_inicio: string;
    fecha_fin?: string | null;
    id_carrera?: number | null;
    docentes_sigafi?: string[] | null;
    alerta_dias?: number | null;
    color_hex?: string | null;
    prioridad?: string | null;
}

export interface EventoCalendario {
    id_evento_calendario: string;
    uuid: string;
    titulo: string;
    descripcion: string;
    categoria_global: string;
    subcategoria: string;
    fecha_inicio: string;
    fecha_fin: string | null;
    es_todo_el_dia: boolean;
    color_hex: string | null;
    url_accion: string | null;
    es_privado: boolean;
    prioridad: string;
    estado: string;
    creado_por: number | null;
    alerta_dias: number | null;
    recurrencia_anual: boolean;
    id_entidad_origen?: number | null;
    uuid_entidad_origen?: string | null;
    tipo_entidad_origen?: string | null;
    roles_visibles?: string | null;
    id_carrera?: number | null;
    nombre_carrera?: string | null;
    nombre_docente?: string | null;
    puede_gestionar?: boolean;
    id_evento_padre?: number | null;
    uuid_evento_padre?: string | null;
    titulo_evento_padre?: string | null;
    fecha_techo_padre?: string | null;
    id_periodo?: string | null;
    codigo_plantilla?: string | null;
    nombre_plantilla?: string | null;
    alcance?: string;
    destinatarios?: CalendarioDestinatario[] | null;
    cantidad_desgloses?: number;
}

export interface EventoPayload {
    titulo: string;
    descripcion: string;
    tipo_evento: string;
    fecha_inicio: string | null;
    fecha_fin: string | null;
    es_todo_el_dia: boolean;
    recurrencia_anual: boolean;
    recurrencia_hasta: null;
    roles_visibles: string | null;
    modulo_origen: string;
    url_accion: string | null;
    color_hex: string | null;
    alerta_dias: number | null;
    activo: boolean;
    es_privado: boolean;
    prioridad: string;
    estado: string;
    id_carrera?: number | null;
    id_evento_padre?: number | null;
    id_periodo?: string | null;
    codigo_plantilla?: string | null;
    alcance?: string | null;
    destinatarios?: CalendarioDestinatarioInput[] | null;
}

// ─────────────────────────────────────────────────────────────
//  API calls
// ─────────────────────────────────────────────────────────────

const formatLocalDate = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

export const getCarrerasUsuario = (): Promise<CalendarioCarrera[]> =>
    api.get('/calendario/carreras').then(r => r.data || []);

export const getCatalogoPlanificacion = (idCarrera?: number | null): Promise<CalendarioCatalogo> =>
    api.get('/calendario/catalogo-planificacion', {
        params: idCarrera ? { idCarrera } : undefined,
    }).then(r => r.data);

export const getCumplimientoEvento = (uuid: string): Promise<CalendarioCumplimiento> =>
    api.get(`/calendario/eventos/${uuid}/cumplimiento`).then(r => r.data);

export const desglosarEvento = (uuidPadre: string, payload: DesglosarEventoRequest): Promise<{ uuid: string }> =>
    api.post(`/calendario/eventos/${uuidPadre}/desglosar`, payload).then(r => r.data);

export const getEventos = (date: Date, idCarrera?: number | null): Promise<EventoCalendario[]> => {
    const desde = new Date(date.getFullYear(), date.getMonth() - 1, 1);
    const hasta = new Date(date.getFullYear(), date.getMonth() + 2, 0);
    return api.get('/calendario/eventos', {
        params: {
            desde: formatLocalDate(desde),
            hasta: formatLocalDate(hasta),
            ...(idCarrera ? { idCarrera } : {}),
        }
    }).then(r => r.data || []);
};

export const getEventosRango = (desde: string, hasta: string): Promise<EventoCalendario[]> =>
    api.get('/calendario/eventos', {
        params: { desde, hasta }
    }).then(r => r.data || []);

export const createEvento = (payload: EventoPayload): Promise<EventoCalendario> =>
    api.post('/calendario/usuario/eventos', payload).then(r => r.data);

export const updateEvento = (uuid: string, payload: EventoPayload): Promise<EventoCalendario> =>
    api.put(`/calendario/usuario/eventos/${uuid}`, payload).then(r => r.data);

export const deleteEvento = (uuid: string): Promise<void> =>
    api.delete(`/calendario/usuario/eventos/${uuid}`).then(() => undefined);

export const createNormativo = (payload: Partial<EventoPayload> & {
    titulo: string;
    tipo_evento: string;
    fecha_inicio: string | null;
    fecha_fin: string | null;
}): Promise<EventoCalendario> =>
    api.post('/calendario/normativos', payload).then(r => r.data);

export const updateNormativo = (uuid: string, payload: Partial<EventoPayload> & {
    titulo: string;
    tipo_evento: string;
    fecha_inicio: string | null;
    fecha_fin: string | null;
}): Promise<EventoCalendario> =>
    api.put(`/calendario/normativos/${uuid}`, payload).then(r => r.data);

export const deleteNormativo = (uuid: string): Promise<void> =>
    api.delete(`/calendario/normativos/${uuid}`).then(() => undefined);

// ─────────────────────────────────────────────────────────────
//  Helpers de UI
// ─────────────────────────────────────────────────────────────

export const CATEGORIAS_CONFIG: Record<string, { label: string; color: string }> = {
    Normativo:    { label: 'CACES / Normativa',            color: '#1E3A8A' },
    Carrera:      { label: 'Evento de Carrera',            color: '#0070f3' },
    Coordinacion: { label: 'Gestión de Coordinación',      color: '#F59E0B' },
    Docente:      { label: 'Asignación Docente',           color: '#8B5CF6' },
    Curricular:   { label: 'Instrumento Curricular (PEA)', color: '#3B82F6' },
    EntregaPea:   { label: 'Entrega PEA Docente',          color: '#2563EB' },
    Revision:     { label: 'Revisión Coordinación',        color: '#8B5CF6' },
    Firmas:       { label: 'Legalización y Firmas',        color: '#10B981' },
    Reunion:      { label: 'Reunión de Área / Asignatura', color: '#EC4899' },
    Personal:     { label: 'Gestión de Coordinación',      color: '#F59E0B' },
};

export const PRIORIDAD_COLORS: Record<string, { bg: string; text: string }> = {
    Alta:  { bg: 'var(--error-subtle)',   text: 'var(--error)' },
    Media: { bg: 'var(--warning-subtle)', text: 'var(--warning)' },
    Baja:  { bg: 'var(--success-subtle)', text: 'var(--success)' },
};

export const ESTADO_LABELS: Record<string, string> = {
    Pendiente:  'Pendiente',
    EnProgreso: 'En Progreso',
    Completado: 'Completado',
    Cancelado:  'Cancelado',
};

export const COLORES_OPCIONES = [
    { value: '#0070f3', label: 'Azul (Plazos / Carrera)' },
    { value: '#1E3A8A', label: 'Azul Marino (Institucional)' },
    { value: '#F59E0B', label: 'Ámbar (Coordinación)' },
    { value: '#8B5CF6', label: 'Morado (Docentes / Revisión)' },
    { value: '#10B981', label: 'Verde (Hitos / Legalización)' },
    { value: '#EF4444', label: 'Rojo (Urgente / Subsanación)' },
];

/** Construye el payload para crear/editar un evento del calendario */
export const buildPayload = (fields: {
    titulo: string;
    descripcion: string;
    tipo: string;
    fechaInicio: string | null;
    fechaFin: string | null;
    esTodoElDia: boolean;
    colorHex: string;
    esPrivado: boolean;
    prioridad: string;
    estado: string;
    alertaDias: number | '';
    recurrenciaAnual: boolean;
    urlAccion?: string | null;
    rolesVisibles?: string | null;
    idCarrera?: number | null;
    idEventoPadre?: number | null;
    idPeriodo?: string | null;
    codigoPlantilla?: string | null;
    alcance?: string | null;
    destinatarios?: CalendarioDestinatarioInput[] | null;
}): EventoPayload => ({
    titulo: fields.titulo,
    descripcion: fields.descripcion,
    tipo_evento: fields.tipo,
    fecha_inicio: fields.fechaInicio || null,
    fecha_fin: fields.fechaInicio ? (fields.fechaFin || null) : null,
    es_todo_el_dia: fields.esTodoElDia,
    recurrencia_anual: fields.recurrenciaAnual,
    recurrencia_hasta: null,
    roles_visibles: fields.rolesVisibles ?? null,
    modulo_origen: fields.codigoPlantilla ? 'PLANIFICACION' : 'PERSONAL',
    url_accion: fields.urlAccion ?? null,
    color_hex: fields.colorHex,
    alerta_dias: fields.alertaDias !== '' ? Number(fields.alertaDias) : null,
    activo: true,
    es_privado: fields.esPrivado,
    prioridad: fields.prioridad,
    estado: fields.estado,
    id_carrera: fields.idCarrera ?? null,
    id_evento_padre: fields.idEventoPadre ?? null,
    id_periodo: fields.idPeriodo ?? null,
    codigo_plantilla: fields.codigoPlantilla ? fields.codigoPlantilla.trim() : null,
    alcance: fields.alcance ?? null,
    destinatarios: fields.destinatarios ?? null,
});

export const EVENTO_CONTEXTO_HELP: Record<string, string> = {
    PROYECTO: 'Este hito está vinculado al módulo de Proyectos. Representa una fecha oficial establecida en el cronograma.',
    CONVOCATORIA: 'Este evento corresponde a un hito oficial del cronograma de Convocatorias.',
};

/** Retorna la explicación conceptual del origen y visibilidad de un hito */
export const getContextDescription = (ev: EventoCalendario): string | null => {
    if (ev.tipo_entidad_origen === 'CALENDARIO_NORMATIVO') {
        const alcance = (ev.alcance || '').toUpperCase();
        if (alcance === 'DOCENTE') {
            return 'Plazo o actividad asignada directamente a docentes específicos dentro de la carrera.';
        }
        if (ev.es_privado) {
            return 'Actividad reservada de Gestión de Coordinación. Visible para la coordinación responsable y supervisión de Coordinación Académica (oculto a docentes).';
        }
        if (alcance === 'COORDINACION') {
            return 'Plazo o directriz dirigida a Coordinadores de Carrera por Coordinación Académica. Oculto a docentes hasta que cada coordinación asigne fechas a su carrera.';
        }
        if (alcance === 'CARRERA' || ev.categoria_global === 'Carrera' || (!ev.es_privado && ev.id_carrera)) {
            return 'Evento compartido con todos los docentes y la coordinación de esta carrera.';
        }
        return ev.categoria_global === 'Normativo'
            ? 'Hito o plazo normativo de carácter institucional o externo (ej. CACES, autoevaluaciones, etc.). Su cumplimiento es auditado.'
            : 'Actividad institucional registrada en el calendario curricular.';
    }
    return EVENTO_CONTEXTO_HELP[ev.tipo_entidad_origen || ''] || null;
};

/**
 * Resuelve la URL de navegación de un evento según su tipo de entidad, subcategoría y rol del usuario.
 */
export const resolveEventUrl = (ev: {
    url_accion?: string | null;
    tipo_entidad_origen?: string | null;
    uuid_entidad_origen?: string | null;
    id_entidad_origen?: number | null;
    categoria_global?: string;
    subcategoria?: string;
    codigo_plantilla?: string | null;
    uuid?: string;
}, isAdmin: boolean = false): string | null => {
    if (ev.url_accion) {
        return ev.url_accion;
    }

    const projectUuid = ev.uuid_entidad_origen || ev.uuid;
    const prefix = isAdmin ? '/documentacion' : '/documentacion/mis-proyectos';

    switch (ev.tipo_entidad_origen) {
        case 'PEA':
        case 'PROYECTO': {
            if (!projectUuid) return `${prefix}`;
            if (ev.subcategoria === 'RevisionCoordinacion' || ev.subcategoria === 'RevisionTecnica') {
                return `/documentacion/revision-tecnica/${projectUuid}`;
            }
            return buildWorkspacePath('PEA_OFICIAL', projectUuid, '?edit=pea-oficial', prefix);
        }
        case 'REVISION':
        case 'PEER_REVIEW':
            return projectUuid ? `/documentacion/revision-tecnica/${projectUuid}` : `${prefix}`;
        case 'MONITOREO':
            return projectUuid ? `${prefix}/monitoreo/${projectUuid}` : `${prefix}`;
        case 'CONVOCATORIA':
        case 'PERIODO':
            return `${prefix}`;
        default:
            break;
    }

    if (ev.codigo_plantilla) {
        return isAdmin ? '/documentacion/proyectos' : '/documentacion/mis-proyectos';
    }

    if ((ev.categoria_global === 'EntregaPea' || ev.categoria_global === 'Proyecto') && projectUuid) {
        return buildWorkspacePath('PEA_OFICIAL', projectUuid, '?edit=pea-oficial', prefix);
    }
    if ((ev.categoria_global === 'Revision' || ev.categoria_global === 'PeerReview') && projectUuid) {
        return `/documentacion/revision-tecnica/${projectUuid}`;
    }
    if (ev.categoria_global === 'Monitoreo' && projectUuid) {
        return `${prefix}/monitoreo/${projectUuid}`;
    }
    if (ev.categoria_global === 'Convocatoria' || ev.categoria_global === 'Normativo') {
        return `${prefix}`;
    }

    return null;
};
