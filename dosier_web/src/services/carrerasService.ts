import api from '../api/axios_config';

export interface CarreraInstitucionalDto {
    id_carrera: number;
    idCarrera?: number;
    nombre: string;
    carrera1?: string;
    alias_carrera?: string | null;
    codigo_cases?: string | null;
    codigo_oficial: string;
    activa: boolean;
}

export const CARRERAS_CHANGED_EVENT = 'dosier-carreras-changed';

const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedCarreras: CarreraInstitucionalDto[] | null = null;
let cachedAt = 0;
let inFlightRequest: Promise<CarreraInstitucionalDto[]> | null = null;

const normalizeCarrera = (raw: Record<string, unknown>): CarreraInstitucionalDto => {
    const idCarrera = Number(raw.id_carrera ?? raw.idCarrera ?? raw.id ?? 0);
    const nombre = String(
        raw.carrera1 ?? raw.carrera_1 ?? raw.nombre_carrera ?? raw.nombreCarrera ?? raw.nombre ?? raw.carrera ?? ''
    ).trim();
    const aliasCarrera = (raw.alias_carrera ?? raw.aliasCarrera ?? null) as string | null;
    const codigoCases = (raw.codigo_cases ?? raw.codigoCases ?? null) as string | null;
    const codigoOficial = (codigoCases && codigoCases.trim()) || (aliasCarrera && aliasCarrera.trim()) || '';
    const activaRaw = raw.activa;
    const activa = activaRaw === undefined || activaRaw === null ? true : Boolean(activaRaw);

    return {
        id_carrera: idCarrera,
        idCarrera,
        nombre,
        carrera1: nombre,
        alias_carrera: aliasCarrera,
        codigo_cases: codigoCases,
        codigo_oficial: codigoOficial,
        activa
    };
};

const isCacheValid = (): boolean =>
    cachedCarreras !== null && Date.now() - cachedAt < CACHE_TTL_MS;

export const getCachedCarrerasInstitucionales = (): CarreraInstitucionalDto[] | null =>
    isCacheValid() ? cachedCarreras : null;

export const invalidateCarrerasCache = (notify = true): void => {
    cachedCarreras = null;
    cachedAt = 0;
    inFlightRequest = null;
    if (notify && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(CARRERAS_CHANGED_EVENT));
    }
};

/**
 * Fuente Única de Verdad (SSOT) en frontend para el catálogo de carreras institucionales.
 * Aplica caché compartida con TTL y deduplicación de llamadas concurrentes en vuelo.
 */
export const getCarrerasInstitucionales = async (options?: {
    force?: boolean;
    incluirInactivas?: boolean;
}): Promise<CarreraInstitucionalDto[]> => {
    const force = Boolean(options?.force);
    const incluirInactivas = Boolean(options?.incluirInactivas);

    let all: CarreraInstitucionalDto[];

    if (!force && isCacheValid()) {
        all = cachedCarreras!;
    } else if (!force && inFlightRequest) {
        all = await inFlightRequest;
    } else {
        const request = api
            .get('/catalogs/carreras')
            .then(res => {
                const rawList = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
                const normalized = rawList.map(normalizeCarrera);
                cachedCarreras = normalized;
                cachedAt = Date.now();
                return normalized;
            })
            .finally(() => {
                if (inFlightRequest === request) {
                    inFlightRequest = null;
                }
            });

        inFlightRequest = request;
        all = await request;
    }

    return incluirInactivas ? all : all.filter(c => c.activa);
};

export const carrerasService = {
    getCarrerasInstitucionales,
    getCachedCarrerasInstitucionales,
    invalidateCarrerasCache
};
