import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockAddToast = vi.fn();
const mockGetPeriodos = vi.fn();
const mockGetPeriodosConfig = vi.fn();
const mockUpdatePeriodosConfig = vi.fn();
const mockGetEventos = vi.fn();
const mockGetCatalogs = vi.fn();

vi.mock('react-router-dom', () => ({
    useSearchParams: () => [new URLSearchParams('tab=periodos'), vi.fn()],
}));

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: true,
        isCoordAcad: true,
        isVicerrector: true,
    }),
}));

vi.mock('../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: mockAddToast }),
}));

vi.mock('../../../../api/ConfirmContext', () => ({
    useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../services/configuracionService', () => ({
    configuracionService: {
        getPeriodos: (...args: any[]) => mockGetPeriodos(...args),
        getPeriodosVisibilidadConfig: (...args: any[]) => mockGetPeriodosConfig(...args),
        updatePeriodosVisibilidadConfig: (...args: any[]) => mockUpdatePeriodosConfig(...args),
        getEventosNormativos: (...args: any[]) => mockGetEventos(...args),
        getCatalogs: (...args: any[]) => mockGetCatalogs(...args),
    },
}));

import { useConfiguracion } from '../useConfiguracion';

describe('useConfiguracion — Lote 6 (visibilidad de períodos y rollback)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetPeriodos.mockResolvedValue([
            { idPeriodo: 'OCT2026', detalle: 'Octubre 2026', activo: true },
            { idPeriodo: 'ABR2026', detalle: 'Abril 2026', activo: false },
            { idPeriodo: 'OCT2025', detalle: 'Octubre 2025', activo: false },
        ]);
        mockGetPeriodosConfig.mockResolvedValue({
            maxPeriodosVisibles: 3,
            mostrarFuturos: false,
            periodosDeshabilitados: ['OCT2025'],
        });
        mockGetEventos.mockResolvedValue([]);
        mockGetCatalogs.mockResolvedValue({});
    });

    it('cubre handleTogglePeriodoVisibilidad (ocultar, reactivar, ignorar activo) y rollback en error', async () => {
        mockUpdatePeriodosConfig.mockResolvedValueOnce({
            maxPeriodosVisibles: 3,
            mostrarFuturos: false,
            periodosDeshabilitados: ['OCT2025', 'ABR2026'],
        });

        const { result } = renderHook(() => useConfiguracion());
        await waitFor(() => {
            expect(result.current.periodosConfig.maxPeriodosVisibles).toBe(3);
        });

        // Ignorar período activo
        await act(async () => {
            await result.current.handleTogglePeriodoVisibilidad({ idPeriodo: 'OCT2026', activo: true } as any);
        });
        expect(mockUpdatePeriodosConfig).not.toHaveBeenCalled();

        // Deshabilitar ABR2026
        await act(async () => {
            await result.current.handleTogglePeriodoVisibilidad({ idPeriodo: 'ABR2026', activo: false } as any);
        });
        expect(mockUpdatePeriodosConfig).toHaveBeenCalledWith({
            maxPeriodosVisibles: 3,
            mostrarFuturos: false,
            periodosDeshabilitados: ['OCT2025', 'ABR2026'],
        });

        // Reactivar OCT2025 pero con error -> rollback
        mockUpdatePeriodosConfig.mockRejectedValueOnce({ response: { data: { message: 'Fallo servidor' } } });
        await act(async () => {
            await result.current.handleTogglePeriodoVisibilidad({ idPeriodo: 'OCT2025', activo: false } as any);
        });
        expect(mockAddToast).toHaveBeenCalledWith('Error al guardar configuración', 'Fallo servidor', 'error');
        expect(result.current.periodosConfig.periodosDeshabilitados).toContain('OCT2025');
    });
});
