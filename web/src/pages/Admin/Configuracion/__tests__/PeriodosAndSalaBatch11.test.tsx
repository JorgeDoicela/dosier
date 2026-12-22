import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mockNavigate = vi.fn();
const mockUseAuth = vi.fn();
const mockGetDocenteCarreras = vi.fn();
const mockGetCarrerasInst = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<any>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => mockUseAuth(),
}));

const stablePeriodos = {
    periodos: [{ id_periodo: 'OCT2026', detalle: 'Octubre 2026' }],
    periodoActivo: { id_periodo: 'OCT2026', detalle: 'Octubre 2026' },
    loading: false,
};

vi.mock('../../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: () => stablePeriodos,
}));

vi.mock('../../../../services/curriculumProjectService', () => ({
    curriculumProjectService: {
        getDocenteCarreras: (...args: any[]) => mockGetDocenteCarreras(...args),
        getCarrerasInstitucionales: (...args: any[]) => mockGetCarrerasInst(...args),
    },
}));

vi.mock('../../../../services/salaCarreraService', () => ({
    salaCarreraService: {
        getEstadoSala: vi.fn().mockResolvedValue({ nombreCarrera: 'Software', materias: [] }),
    },
}));

vi.mock('../../../../core/cowork', () => ({
    useCoWork: () => ({ isConnected: true, peers: [], ydoc: null }),
    coworkUserFromAuth: () => ({ id: '1', name: 'Docente', color: '#0070f3' }),
}));

vi.mock('../../../../components/DOSIER/DOSIERBuilderShell', () => ({
    default: ({ title }: any) => <div data-testid="builder-shell">{title}</div>,
}));

vi.mock('../../../Curriculum/SalaCarrera/components/PerfilEgresoPopover', () => ({
    PerfilEgresoPopover: () => <div />,
}));
vi.mock('../../../Curriculum/SalaCarrera/components/MallaDocentesPopover', () => ({
    MallaDocentesPopover: () => <div />,
}));
vi.mock('../../../Curriculum/SalaCarrera/pizarra/SalaPizarraCanvas', () => ({
    SalaPizarraCanvas: () => <div />,
}));

import { PeriodosTab } from '../PeriodosTab';
import { SalaCarreraPage } from '../../../Curriculum/SalaCarrera/SalaCarreraPage';

describe('PeriodosTab y SalaCarreraPage — Lote 11', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetDocenteCarreras.mockResolvedValue([{ id_carrera: 9, nombre_carrera: 'Software' }]);
        mockGetCarrerasInst.mockResolvedValue([{ id_carrera: 9, nombre_carrera: 'Software' }]);
        mockUseAuth.mockReturnValue({
            user: { id_usuario: 1, nombre: 'Docente', roles: ['dosier_docente'] },
            isAdmin: false,
            isVicerrector: false,
            activeRole: 'dosier_docente',
        });
    });

    it('cubre PeriodosTab: visibilidad de selectores, guardar, ocultar/habilitar, editar, toggle y solo lectura', () => {
        const setPeriodosConfig = vi.fn();
        const handleSavePeriodosConfig = vi.fn();
        const handleTogglePeriodoVisibilidad = vi.fn();
        const handleOpenPeriodoModal = vi.fn();
        const handleTogglePeriodo = vi.fn();
        const setDetailItem = vi.fn();

        const periodos: any[] = [
            { idPeriodo: 'OCT2026', detalle: 'Octubre 2026', fechaInicial: '2026-10-01T00:00:00', fechaFinal: '2027-03-01T00:00:00', activo: true, habilitadoEnSelectores: true },
            { idPeriodo: 'ABR2026', detalle: 'Abril 2026', fechaInicial: '2026-04-01T00:00:00', fechaFinal: '2026-09-01T00:00:00', activo: false, habilitadoEnSelectores: true },
            { idPeriodo: 'OCT2025', detalle: 'Octubre 2025', fechaInicial: null, fechaFinal: null, activo: false, habilitadoEnSelectores: false },
        ];

        const baseHook: any = {
            filteredPeriodos: periodos,
            canManagePeriodos: true,
            periodosConfig: { maxPeriodosVisibles: 3, mostrarFuturos: false, periodosDeshabilitados: ['OCT2025'] },
            setPeriodosConfig,
            savingPeriodosConfig: false,
            handleSavePeriodosConfig,
            handleTogglePeriodoVisibilidad,
            handleOpenPeriodoModal,
            handleTogglePeriodo,
            isPeriodoModalOpen: false,
            setIsPeriodoModalOpen: vi.fn(),
            editingPeriodo: null,
            periodoForm: { idPeriodo: '', detalle: '', fechaInicial: '', fechaFinal: '', activo: true },
            setPeriodoForm: vi.fn(),
            handleSavePeriodo: vi.fn(),
        };

        const { rerender } = render(
            <PeriodosTab hook={baseHook} setDetailItem={setDetailItem} />
        );

        // Cambiar límite y checkbox
        fireEvent.change(screen.getByLabelText(/Límite visible en selectores/i), { target: { value: '5' } });
        expect(setPeriodosConfig).toHaveBeenCalledWith(expect.objectContaining({ maxPeriodosVisibles: 5 }));

        fireEvent.click(screen.getByRole('checkbox'));
        expect(setPeriodosConfig).toHaveBeenCalledWith(expect.objectContaining({ mostrarFuturos: true }));

        fireEvent.click(screen.getByRole('button', { name: 'Guardar visibilidad' }));
        expect(handleSavePeriodosConfig).toHaveBeenCalled();

        // Ocultar y Habilitar
        fireEvent.click(screen.getByRole('button', { name: 'Ocultar' }));
        expect(handleTogglePeriodoVisibilidad).toHaveBeenCalledWith(periodos[1]);
        fireEvent.click(screen.getByRole('button', { name: 'Habilitar' }));
        expect(handleTogglePeriodoVisibilidad).toHaveBeenCalledWith(periodos[2]);

        // Editar y Activar/Desactivar
        fireEvent.click(screen.getAllByTitle('Editar Período')[0]);
        expect(handleOpenPeriodoModal).toHaveBeenCalledWith(periodos[0]);
        fireEvent.click(screen.getAllByTitle('Activar/Desactivar')[0]);
        expect(handleTogglePeriodo).toHaveBeenCalledWith(periodos[0]);

        // Clic en fila
        fireEvent.click(screen.getByText('OCT2026'));
        expect(setDetailItem).toHaveBeenCalledWith({ type: 'periodo', data: periodos[0] });

        // Solo lectura
        rerender(
            <PeriodosTab
                hook={{ ...baseHook, canManagePeriodos: false }}
                setDetailItem={setDetailItem}
            />
        );
        expect(screen.getAllByText('Solo lectura').length).toBe(3);
    });

    it('cubre SalaCarreraPage: redirección automática a primera carrera con período activo y modo Vicerrector', async () => {
        const { unmount } = render(
            <MemoryRouter initialEntries={['/salas-curriculares']}>
                <Routes>
                    <Route path="/salas-curriculares" element={<SalaCarreraPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(mockNavigate).toHaveBeenCalledWith('/salas-curriculares/9?periodo=OCT2026', { replace: true });
        });
        unmount();

        mockNavigate.mockClear();
        mockUseAuth.mockReturnValue({
            user: { id_usuario: 2, nombre: 'Vicerrector', roles: ['dosier_vicerrector'] },
            isAdmin: false,
            isVicerrector: true,
            activeRole: 'dosier_vicerrector',
        });

        render(
            <MemoryRouter initialEntries={['/salas-curriculares/9']}>
                <Routes>
                    <Route path="/salas-curriculares/:idCarrera" element={<SalaCarreraPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(mockNavigate).toHaveBeenCalledWith('/documentacion', { replace: true });
        });
    });
});
