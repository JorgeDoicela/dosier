import { useCallback, useEffect, useState } from 'react';
import {
    CARRERAS_CHANGED_EVENT,
    getCachedCarrerasInstitucionales,
    getCarrerasInstitucionales,
    type CarreraInstitucionalDto
} from '../services/carrerasService';

export interface UseCarrerasInstitucionalesResult {
    carreras: CarreraInstitucionalDto[];
    loading: boolean;
    error: boolean;
    refresh: () => Promise<CarreraInstitucionalDto[]>;
}

/**
 * Hook centralizado para consumir el catálogo de carreras institucionales del ISTPET
 * con caché compartida y revalidación automática tras cambios en Gestión de Carrera.
 */
export function useCarrerasInstitucionales(options?: {
    incluirInactivas?: boolean;
}): UseCarrerasInstitucionalesResult {
    const incluirInactivas = Boolean(options?.incluirInactivas);
    const initialCache = getCachedCarrerasInstitucionales();
    const initialList = initialCache
        ? incluirInactivas
            ? initialCache
            : initialCache.filter(c => c.activa)
        : [];

    const [carreras, setCarreras] = useState<CarreraInstitucionalDto[]>(initialList);
    const [loading, setLoading] = useState<boolean>(initialCache === null);
    const [error, setError] = useState<boolean>(false);

    const load = useCallback(
        async (force = false): Promise<CarreraInstitucionalDto[]> => {
            if (force || !getCachedCarrerasInstitucionales()) {
                setLoading(true);
            }
            setError(false);
            try {
                const list = await getCarrerasInstitucionales({ force, incluirInactivas });
                setCarreras(list);
                return list;
            } catch {
                setError(true);
                return [];
            } finally {
                setLoading(false);
            }
        },
        [incluirInactivas]
    );

    useEffect(() => {
        let mounted = true;
        getCarrerasInstitucionales({ incluirInactivas })
            .then(list => {
                if (!mounted) return;
                setCarreras(list);
                setError(false);
            })
            .catch(() => {
                if (!mounted) return;
                setError(true);
            })
            .finally(() => {
                if (mounted) setLoading(false);
            });

        const handleChanged = () => {
            if (!mounted) return;
            load(true).catch(() => {});
        };

        window.addEventListener(CARRERAS_CHANGED_EVENT, handleChanged);
        return () => {
            mounted = false;
            window.removeEventListener(CARRERAS_CHANGED_EVENT, handleChanged);
        };
    }, [incluirInactivas, load]);

    const refresh = useCallback(() => load(true), [load]);

    return { carreras, loading, error, refresh };
}
