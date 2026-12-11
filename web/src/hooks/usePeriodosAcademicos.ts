import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    getCachedPeriodosAcademicos,
    getPeriodosAcademicos,
    PERIODOS_CHANGED_EVENT,
    type PeriodoAcademicoDto
} from '../services/periodosService';

export interface UsePeriodosAcademicosResult {
    periodos: PeriodoAcademicoDto[];
    periodoActivo: PeriodoAcademicoDto | null;
    loading: boolean;
    error: boolean;
    refresh: () => Promise<PeriodoAcademicoDto[]>;
}

/**
 * Hook centralizado para consumir el catálogo institucional de períodos académicos
 * desde el SSOT con caché compartida y revalidación automática ante cambios administrativos.
 */
export function usePeriodosAcademicos(enabled = true): UsePeriodosAcademicosResult {
    const initialCache = enabled ? getCachedPeriodosAcademicos() : null;
    const [periodos, setPeriodos] = useState<PeriodoAcademicoDto[]>(initialCache ?? []);
    const [loading, setLoading] = useState<boolean>(enabled && initialCache === null);
    const [error, setError] = useState<boolean>(false);

    const load = useCallback(async (force = false): Promise<PeriodoAcademicoDto[]> => {
        if (force || !getCachedPeriodosAcademicos()) {
            setLoading(true);
        }
        setError(false);
        try {
            const list = await getPeriodosAcademicos({ force });
            setPeriodos(list);
            return list;
        } catch {
            setError(true);
            return [];
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!enabled) return;
        let mounted = true;
        getPeriodosAcademicos()
            .then(list => {
                if (!mounted) return;
                setPeriodos(list);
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

        window.addEventListener(PERIODOS_CHANGED_EVENT, handleChanged);
        return () => {
            mounted = false;
            window.removeEventListener(PERIODOS_CHANGED_EVENT, handleChanged);
        };
    }, [enabled, load]);

    const periodoActivo = useMemo(
        () => periodos.find(p => p.es_activo) ?? periodos[0] ?? null,
        [periodos]
    );

    const refresh = useCallback(() => load(true), [load]);

    return { periodos, periodoActivo, loading, error, refresh };
}
