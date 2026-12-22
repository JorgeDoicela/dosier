import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockGetUsers = vi.fn();
const mockUpdateUserElegible = vi.fn();
const mockGetCarreras = vi.fn();

vi.mock('react-router-dom', () => ({
    useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

vi.mock('../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: vi.fn(), showToast: vi.fn() }),
}));

vi.mock('../../../../api/ConfirmContext', () => ({
    useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: true,
        isCoordAcad: true,
        isCoordCarrera: false,
        isVicerrector: true,
        user: { id_usuario: 1 },
    }),
}));

vi.mock('../../../../services/usersService', () => ({
    usersService: {
        getUsers: (...args: any[]) => mockGetUsers(...args),
        updateUserElegible: (...args: any[]) => mockUpdateUserElegible(...args),
    },
    default: {
        getUsers: (...args: any[]) => mockGetUsers(...args),
        updateUserElegible: (...args: any[]) => mockUpdateUserElegible(...args),
    },
}));

vi.mock('../../../../services/carrerasService', () => ({
    getCarrerasInstitucionales: (...args: any[]) => mockGetCarreras(...args),
}));

import { useUsersPage } from '../useUsersPage';

describe('useUsersPage — Lote 9 (handleToggleElegible y filtros)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetCarreras.mockResolvedValue([{ id_carrera: 9, nombre: 'Software' }]);
        mockGetUsers.mockResolvedValue({
            items: [
                { id_usuario: 10, id_profesor: '17001', nombre: 'Ana Pérez', elegible: true },
                { id_usuario: 11, id_profesor: '17002', nombre: 'Luis Gómez', elegible: false },
            ],
            total: 2,
            total_pages: 1,
        });
        mockUpdateUserElegible.mockResolvedValue({ id_usuario: 10, elegible: false });
    });

    it('cubre handleToggleElegible en modo TODOS, con filtro activo y manejo de error', async () => {
        const { result } = renderHook(() => useUsersPage());

        await waitFor(() => {
            expect(result.current.users.length).toBeGreaterThanOrEqual(2);
        });

        // Sin id_usuario -> no-op
        await act(async () => {
            await result.current.handleToggleElegible({ id_profesor: '000' } as any);
        });
        expect(mockUpdateUserElegible).not.toHaveBeenCalled();

        // Toggle con filtro TODOS -> actualización optimista en memoria
        await act(async () => {
            await result.current.handleToggleElegible(result.current.users[0]);
        });
        expect(mockUpdateUserElegible).toHaveBeenCalledWith(10, false);

        // Toggle con filtroElegible activo -> recarga fetchUsers
        act(() => result.current.setFiltroElegible('ELEGIBLES'));
        await waitFor(() => expect(result.current.filtroElegible).toBe('ELEGIBLES'));

        await act(async () => {
            await result.current.handleToggleElegible({ id_usuario: 11, id_profesor: '17002', elegible: false } as any);
        });
        expect(mockUpdateUserElegible).toHaveBeenCalledWith(11, true);

        // Error en actualización
        mockUpdateUserElegible.mockRejectedValueOnce({ response: { data: { message: 'Error BD' } } });
        await act(async () => {
            await result.current.handleToggleElegible({ id_usuario: 10, id_profesor: '17001', elegible: true } as any);
        });
        expect(result.current.error).toBe('Error BD');
    });
});
