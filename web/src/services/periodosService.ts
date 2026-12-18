import api from '../api/axios_config';

export interface PeriodoAcademicoDto {
    id_periodo: string;
    detalle?: string;
    nombre_periodo?: string;
    nombrePeriodo?: string;
    fecha_inicial?: string;
    fecha_final?: string;
    es_activo: boolean;
}

export const PERIODOS_CHANGED_EVENT = 'dosier-periodos-changed';
export const MAX_PERIODOS_VISIBLES = 3;

const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedPeriodos: PeriodoAcademicoDto[] | null = null;
let cachedAt = 0;
let inFlightRequest: Promise<PeriodoAcademicoDto[]> | null = null;

const normalizePeriodo = (raw: Record<string, unknown>): PeriodoAcademicoDto => {
    const idPeriodo = String(raw.id_periodo ?? raw.idPeriodo ?? '');
    const detalleRaw = raw.detalle ?? raw.nombre_periodo ?? raw.nombrePeriodo;
    const detalle = detalleRaw !== undefined && detalleRaw !== null ? String(detalleRaw) : undefined;
    const fechaInicial = raw.fecha_inicial ?? raw.fechaInicial;
    const fechaFinal = raw.fecha_final ?? raw.fechaFinal;
    const esActivo = Boolean(raw.es_activo ?? raw.esActivo ?? raw.activo ?? false);

    return {
        id_periodo: idPeriodo,
        detalle,
        nombre_periodo: detalle,
        fecha_inicial: fechaInicial ? String(fechaInicial) : undefined,
        fecha_final: fechaFinal ? String(fechaFinal) : undefined,
        es_activo: esActivo
    };
};

export interface FormatPeriodoLabelOptions {
    showActiveBadge?: boolean;
    activeBadgeText?: string;
    showCode?: boolean;
}

/**
 * Formatea de manera única y consistente la etiqueta visible de un período académico.
 * Siempre prioriza el nombre descriptivo oficial (`detalle` / `nombre_periodo`) sobre el código técnico.
 */
export const formatPeriodoLabel = (
    periodo: Pick<PeriodoAcademicoDto, 'id_periodo' | 'detalle' | 'nombre_periodo' | 'nombrePeriodo' | 'es_activo'>,
    options: FormatPeriodoLabelOptions = {}
): string => {
    const {
        showActiveBadge = true,
        activeBadgeText = 'Activo',
        showCode = false
    } = options;

    const id = (periodo.id_periodo || '').trim();
    const nombre = (periodo.detalle || periodo.nombre_periodo || periodo.nombrePeriodo || '').trim();
    const base = nombre || id;
    const isActivo = Boolean(periodo.es_activo);

    if (showCode && nombre && id && nombre.toUpperCase() !== id.toUpperCase()) {
        return isActivo && showActiveBadge
            ? `${nombre} (${id} · ${activeBadgeText})`
            : `${nombre} (${id})`;
    }

    return isActivo && showActiveBadge ? `${base} (${activeBadgeText})` : base;
};

const isCacheValid = (): boolean =>
    cachedPeriodos !== null && Date.now() - cachedAt < CACHE_TTL_MS;

/**
 * Devuelve la copia en caché si está vigente (útil para inicializar estado sin parpadeo).
 */
export const getCachedPeriodosAcademicos = (): PeriodoAcademicoDto[] | null =>
    isCacheValid() ? cachedPeriodos : null;

/**
 * Invalida la caché compartida de períodos académicos y notifica a los suscriptores montados.
 */
export const invalidatePeriodosCache = (notify = true): void => {
    cachedPeriodos = null;
    cachedAt = 0;
    inFlightRequest = null;
    if (notify && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(PERIODOS_CHANGED_EVENT));
    }
};

/**
 * Fuente Única de Verdad (SSOT) en frontend para el catálogo oficial de períodos académicos.
 * Aplica caché compartida con TTL y deduplicación de solicitudes concurrentes en vuelo.
 */
export const getPeriodosAcademicos = async (options?: {
    force?: boolean;
}): Promise<PeriodoAcademicoDto[]> => {
    const force = Boolean(options?.force);

    if (!force && isCacheValid()) {
        return cachedPeriodos!;
    }

    if (!force && inFlightRequest) {
        return inFlightRequest;
    }

    const request = api
        .get('/docente-asignaturas/periodos')
        .then(res => {
            const rawList = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
            const mapped = rawList.map(normalizePeriodo);
            const activo = mapped.find(p => p.es_activo);
            const fechaActivo = activo?.fecha_inicial ? activo.fecha_inicial.slice(0, 10) : null;
            const sinFuturos = fechaActivo
                ? mapped.filter(p => p.es_activo || !p.fecha_inicial || p.fecha_inicial.slice(0, 10) <= fechaActivo)
                : mapped;
            const normalized = sinFuturos.slice(0, MAX_PERIODOS_VISIBLES);
            cachedPeriodos = normalized;
            cachedAt = Date.now();
            return normalized;
        })
        .finally(() => {
            if (inFlightRequest === request) {
                inFlightRequest = null;
            }
        });

    inFlightRequest = request;
    return request;
};

/**
 * Resuelve el período académico institucional activo directamente desde la caché compartida
 * sin disparar una segunda petición HTTP a /periodo-activo.
 */
export const getPeriodoActivo = async (options?: {
    force?: boolean;
}): Promise<PeriodoAcademicoDto | null> => {
    try {
        const list = await getPeriodosAcademicos(options);
        return list.find(p => p.es_activo) ?? list[0] ?? null;
    } catch {
        return null;
    }
};

export const periodosService = {
    getPeriodosAcademicos,
    getPeriodoActivo,
    getCachedPeriodosAcademicos,
    invalidatePeriodosCache
};
