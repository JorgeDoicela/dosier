import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useAnalyticsData } from '../useAnalyticsData';

const mockGetProjects = vi.fn();
const mockGetStats = vi.fn();
const mockGetCarreras = vi.fn();
const mockUsePeriodos = vi.fn();

vi.mock('../../../../services/analyticsService', () => ({
    analyticsService: {
        getProjects: (...args: any[]) => mockGetProjects(...args),
        getStats: (...args: any[]) => mockGetStats(...args),
        getCarreras: (...args: any[]) => mockGetCarreras(...args),
    },
}));

vi.mock('../../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: () => mockUsePeriodos(),
}));

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: true,
        isVicerrector: false,
        isCoordAcad: false,
        isCoordCarrera: false,
    }),
}));

describe('useAnalyticsData', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetProjects.mockResolvedValue([
            {
                id: 1,
                convocatoriaTitulo: '2026-I OCT2026',
                carrera: 'Software',
                estado: 'Aprobado',
            },
            {
                id: 2,
                convocatoriaTitulo: 'Período Especial',
                carrera: 'Redes',
                estado: 'Borrador',
            },
            {
                id: 3,
                convocatoriaTitulo: '',
                carrera: 'Software',
                estado: 'EnRevision',
            },
        ]);
        mockGetStats.mockResolvedValue({ total: 3 });
        mockGetCarreras.mockResolvedValue([{ carrera1: 'Software' }]);
    });

    it('prioriza el catálogo de períodos oficial y filtra por detalle de período', async () => {
        mockUsePeriodos.mockReturnValue({
            periodos: [
                { id_periodo: 'OCT2026', detalle: 'Período Especial' },
                { id_periodo: 'ABR2026', detalle: 'Abril 2026' },
            ],
        });

        const { result } = renderHook(() => useAnalyticsData('OCT2026', 'TODAS'));

        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });

        expect(result.current.processed.dbPeriods).toEqual(['OCT2026', 'ABR2026']);
        expect(result.current.processed.filteredProjects.length).toBe(2);
    });

    it('usa los períodos derivados de proyectos cuando el catálogo oficial está vacío', async () => {
        mockUsePeriodos.mockReturnValue({ periodos: [] });

        const { result } = renderHook(() => useAnalyticsData('TODOS', 'TODAS'));

        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });

        expect(result.current.processed.dbPeriods).toEqual(['2026-I', 'PERÍODO ESPECIAL']);
    });
});
