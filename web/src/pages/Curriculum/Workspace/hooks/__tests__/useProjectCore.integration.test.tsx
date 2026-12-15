import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import React from 'react';
import { useProjectCore } from '../useProjectCore';
import { documentInstanceService } from '../../../../../services/documentInstanceService';
import { documentPortfolioService } from '../../../../../services/documentPortfolioService';
import { curriculumProjectService } from '../../../../../services/curriculumProjectService';

vi.mock('../../../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: false,
        isLoading: false,
        roles: ['dosier_docente'],
        user: { id_usuario: 1, roles: ['dosier_docente'] },
    }),
}));

vi.mock('../../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ showToast: vi.fn(), addToast: vi.fn() }),
}));

vi.mock('../../../../../api/ConfirmContext', () => ({
    useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../../services/documentInstanceService', () => ({
    documentInstanceService: {
        getById: vi.fn(),
        getByEntityUuid: vi.fn(),
        resolve: vi.fn().mockResolvedValue({ uuid: 'inst-12345678' }),
    },
}));

vi.mock('../../../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getCapabilities: vi.fn(),
    },
}));

vi.mock('../../../../../services/curriculumProjectService', () => ({
    curriculumProjectService: {
        getProjectDetail: vi.fn(),
    },
}));

const makeWrapper = (initialUrl: string) => {
    return ({ children }: { children: React.ReactNode }) => (
        <MemoryRouter initialEntries={[initialUrl]}>
            <Routes>
                <Route path="/documentacion/workspace/:templateCode/:projectUuid" element={<>{children}</>} />
            </Routes>
        </MemoryRouter>
    );
};

describe('useProjectCore — flujo multi-documento', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('carga instancia no-PEA con sus capacidades y activa el templateCode por defecto', async () => {
        (documentInstanceService.getById as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            uuid: 'inst-12345678',
            template_code: 'PLAN_ANALITICO',
            titulo_instancia: 'Plan Analítico SOF-101',
            workflow_state: 'Borrador',
            estado: 1,
        });
        (documentPortfolioService.getCapabilities as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            workflow_state: 'Borrador',
            rol_acceso: 'Propietario',
            puede_editar: true,
            puede_firmar: false,
        });

        const onFetched = vi.fn();
        const { result } = renderHook(() => useProjectCore(), {
            wrapper: makeWrapper('/documentacion/workspace/plan-analitico/inst-12345678'),
        });

        await act(async () => {
            await result.current.fetchProject(onFetched);
        });

        expect(result.current.isLoading).toBe(false);
        expect(result.current.currentProject?.uuid).toBe('inst-12345678');
        expect(result.current.currentProject?.puedeEditar).toBe(true);
        expect(result.current.isUnauthorized).toBe(false);
        expect(result.current.isNotFound).toBe(false);
        expect(onFetched).toHaveBeenCalled();
    });

    it('marca isUnauthorized cuando rol_acceso es SinAcceso', async () => {
        (documentInstanceService.getById as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            uuid: 'inst-blocked',
            template_code: 'PLAN_ANALITICO',
        });
        (documentPortfolioService.getCapabilities as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            rol_acceso: 'SinAcceso',
            puede_editar: false,
            puede_firmar: false,
        });

        const { result } = renderHook(() => useProjectCore(), {
            wrapper: makeWrapper('/documentacion/workspace/plan-analitico/inst-blocked'),
        });

        await act(async () => {
            await result.current.fetchProject();
        });

        expect(result.current.isLoading).toBe(false);
        expect(result.current.isUnauthorized).toBe(true);
    });

    it('marca isUnauthorized cuando getById devuelve 403', async () => {
        (documentInstanceService.getById as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
            response: { status: 403 },
        });
        (documentPortfolioService.getCapabilities as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

        const { result } = renderHook(() => useProjectCore(), {
            wrapper: makeWrapper('/documentacion/workspace/plan-analitico/inst-403'),
        });

        await act(async () => {
            await result.current.fetchProject();
        });

        expect(result.current.isLoading).toBe(false);
        expect(result.current.isUnauthorized).toBe(true);
    });

    it('continúa al fallback legacy si getById devuelve 404', async () => {
        (documentInstanceService.getById as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
            response: { status: 404 },
        });
        (documentPortfolioService.getCapabilities as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('not found'));
        (curriculumProjectService.getProjectDetail as ReturnType<typeof vi.fn>).mockRejectedValue({
            response: { status: 404 },
        });

        const { result } = renderHook(() => useProjectCore(), {
            wrapper: makeWrapper('/documentacion/workspace/plan-analitico/legacy-uuid'),
        });

        await act(async () => {
            await result.current.fetchProject();
        });

        expect(result.current.isLoading).toBe(false);
        expect(curriculumProjectService.getProjectDetail).toHaveBeenCalled();
    });
});
