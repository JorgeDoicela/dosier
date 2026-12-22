import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { format, addDays } from 'date-fns';

const mockNavigate = vi.fn();
const mockAddToast = vi.fn();
const mockUseAuth = vi.fn();
const mockUsePeriodos = vi.fn();
const mockGetMisMaterias = vi.fn();
const mockCrearPea = vi.fn();
const mockGetPortfolioAnalytics = vi.fn();
const mockGetPortfolioTray = vi.fn();
const mockGetEventosRango = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<any>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => mockUseAuth(),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: mockAddToast }),
}));

vi.mock('../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: () => mockUsePeriodos(),
}));

vi.mock('../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../services/docenteAsignaturasService', () => ({
    docenteAsignaturasService: {
        getMisMaterias: (...args: any[]) => mockGetMisMaterias(...args),
    },
}));

vi.mock('../../../services/peaService', () => ({
    crearPeaDesdeAsignacion: (...args: any[]) => mockCrearPea(...args),
}));

vi.mock('../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getPortfolioAnalytics: (...args: any[]) => mockGetPortfolioAnalytics(...args),
        getPortfolioTray: (...args: any[]) => mockGetPortfolioTray(...args),
    },
}));

vi.mock('../../../services/calendarioService', async () => {
    const actual = await vi.importActual<any>('../../../services/calendarioService');
    return {
        ...actual,
        getEventos: (...args: any[]) => mockGetEventosRango(...args),
        getEventosRango: (...args: any[]) => mockGetEventosRango(...args),
    };
});

vi.mock('../Roles/CoordAcadDashboard', () => ({
    CoordAcadDashboard: () => <div data-testid="coord-acad-dash">CoordAcad</div>,
}));
vi.mock('../Roles/CoordCarreraDashboard', () => ({
    CoordCarreraDashboard: () => <div data-testid="coord-carrera-dash">CoordCarrera</div>,
}));
vi.mock('../Roles/VicerrectorDashboard', () => ({
    VicerrectorDashboard: () => <div data-testid="vicerrector-dash">Vicerrector</div>,
}));
vi.mock('../Roles/AdminPeaDashboard', () => ({
    AdminPeaDashboard: () => <div data-testid="admin-dash">Admin</div>,
}));
vi.mock('../Roles/Components/RoleFlowBanner', () => ({
    RoleFlowBanner: ({ rolActivo, onCambiarRol }: any) => (
        <div data-testid="role-banner">
            <span>{rolActivo}</span>
            <button onClick={() => onCambiarRol('DOCENTE')}>SimDocente</button>
        </div>
    ),
}));
vi.mock('../Roles/Components/DocenteActividadesPanel', () => ({
    DocenteActividadesPanel: ({ materias, onIniciarPea, onContinuarPea, onAbrirExpediente, onVerPortafolio }: any) => (
        <div data-testid="actividades-panel">
            <span>Materias:{materias.length}</span>
            {materias[0] && (
                <>
                    <button onClick={() => onIniciarPea(materias[0])}>IniciarPEA</button>
                    <button onClick={() => onContinuarPea(materias[0])}>ContinuarPEA</button>
                </>
            )}
            <button onClick={() => onAbrirExpediente(99)}>AbrirExp</button>
            <button onClick={onVerPortafolio}>VerPort</button>
        </div>
    ),
}));

import Dashboard from '../Dashboard';
import { PortfolioPendientesWidget } from '../Roles/Components/PortfolioPendientesWidget';
import { DocentePeaDashboard } from '../Roles/DocentePeaDashboard';
import { DocenteAgendaWidget } from '../Roles/Components/DocenteAgendaWidget';

describe('Dashboard y Widgets — Lote 3', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUsePeriodos.mockReturnValue({
            periodoActivo: { id_periodo: 'OCT2026', detalle: 'Octubre 2026' },
            loading: false,
        });
        mockGetMisMaterias.mockResolvedValue([]);
        mockGetEventosRango.mockResolvedValue([]);
    });

    it('cubre Dashboard para cada rol activo (admin, vicerrector, coord_acad, coord_carrera, docente) y loading', () => {
        mockUseAuth.mockReturnValue({ isLoading: true });
        const { rerender } = render(<MemoryRouter><Dashboard /></MemoryRouter>);
        expect(screen.getByText(/Cargando panel de control/)).toBeInTheDocument();

        mockUseAuth.mockReturnValue({
            isLoading: false,
            isAdmin: true,
            activeRole: 'dosier_admin',
        });
        rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
        expect(screen.getByTestId('admin-dash')).toBeInTheDocument();
        fireEvent.click(screen.getByText('SimDocente'));

        mockUseAuth.mockReturnValue({
            isLoading: false,
            isAdmin: false,
            isVicerrector: true,
            activeRole: 'dosier_vicerrector',
        });
        rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
        expect(screen.getByTestId('vicerrector-dash')).toBeInTheDocument();

        mockUseAuth.mockReturnValue({
            isLoading: false,
            isAdmin: false,
            isCoordAcad: true,
            activeRole: 'dosier_coord_acad',
        });
        rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
        expect(screen.getByTestId('coord-acad-dash')).toBeInTheDocument();

        mockUseAuth.mockReturnValue({
            isLoading: false,
            isAdmin: false,
            isCoordCarrera: true,
            activeRole: 'dosier_coord_carrera',
        });
        rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
        expect(screen.getByTestId('coord-carrera-dash')).toBeInTheDocument();

        mockUseAuth.mockReturnValue({
            isLoading: false,
            isAdmin: false,
            isDocente: true,
            activeRole: 'dosier_docente',
        });
        rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
        expect(screen.getByText('Panel Docente')).toBeInTheDocument();
    });

    it('cubre PortfolioPendientesWidget en modo pendientes (>4), resumen por analytics y vacío', async () => {
        mockGetPortfolioAnalytics.mockResolvedValueOnce([
            { template_code: 'PEA_OFICIAL', template_name: 'PEA', total: 10, aprobado: 5 },
            { template_code: 'PLAN_ANALITICO', template_name: '2. Plan Analítico', total: 6, aprobado: 2 },
        ]);
        mockGetPortfolioTray.mockResolvedValueOnce([
            { uuid: 'p0', template_code: 'PEA_OFICIAL', template_name: 'PEA', title: 'PEA Ignorado' },
            { uuid: 'p1', template_code: 'PLAN_ANALITICO', template_name: 'Plan', title: 'Plan 1', nombre_asignatura: 'Algoritmos', nombre_docente: 'Ana' },
            { uuid: 'p2', template_code: 'PLAN_ANALITICO', template_name: 'Plan', title: 'Plan 2' },
            { uuid: 'p3', template_code: 'PLAN_ANALITICO', template_name: 'Plan', title: 'Plan 3' },
            { uuid: 'p4', template_code: 'PLAN_ANALITICO', template_name: 'Plan', title: 'Plan 4' },
            { uuid: 'p5', template_code: 'PLAN_ANALITICO', template_name: 'Plan', title: 'Plan 5' },
        ]);

        const { unmount } = render(<MemoryRouter><PortfolioPendientesWidget /></MemoryRouter>);
        await waitFor(() => {
            expect(screen.getByText('Plan 1')).toBeInTheDocument();
        });
        expect(screen.getByText('+1 documentos más en revisión')).toBeInTheDocument();

        fireEvent.click(screen.getAllByRole('button', { name: 'Revisar' })[0]);
        expect(mockNavigate).toHaveBeenCalled();

        fireEvent.click(screen.getByText('+1 documentos más en revisión'));
        fireEvent.click(screen.getByText('Ver todos'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion?tab=portafolio');
        unmount();

        // Analytics sin pendientes
        mockGetPortfolioAnalytics.mockResolvedValueOnce([
            { template_code: 'PLAN_ANALITICO', template_name: 'Plan Analítico', total: 4, aprobado: 4 },
        ]);
        mockGetPortfolioTray.mockResolvedValueOnce([]);
        const r2 = render(<MemoryRouter><PortfolioPendientesWidget /></MemoryRouter>);
        await waitFor(() => {
            expect(screen.getByText('4/4 aprob.')).toBeInTheDocument();
        });
        r2.unmount();

        // Vacío
        mockGetPortfolioAnalytics.mockRejectedValueOnce(new Error('err'));
        mockGetPortfolioTray.mockRejectedValueOnce(new Error('err'));
        render(<MemoryRouter><PortfolioPendientesWidget /></MemoryRouter>);
        await waitFor(() => {
            expect(screen.getByText('Sin documentos adicionales pendientes de revisión.')).toBeInTheDocument();
        });
    });

    it('cubre DocentePeaDashboard: sin periodo, carga, crear PEA éxito/error y navegación', async () => {
        mockUsePeriodos.mockReturnValueOnce({ periodoActivo: null, loading: false });
        const r0 = render(<MemoryRouter><DocentePeaDashboard /></MemoryRouter>);
        await waitFor(() => expect(screen.getByText('Materias:0')).toBeInTheDocument());
        r0.unmount();

        mockUsePeriodos.mockReturnValue({ periodoActivo: { id_periodo: 'OCT2026' }, loading: false });
        mockGetMisMaterias.mockResolvedValueOnce([
            { id_asignacion: 77, nombre_asignatura: 'Base de Datos', uuid_pea: 'pea-uuid-1' },
        ]);
        mockCrearPea.mockResolvedValueOnce({ uuid: 'pea-nuevo-1' });

        render(<MemoryRouter><DocentePeaDashboard /></MemoryRouter>);
        await waitFor(() => expect(screen.getByText('Materias:1')).toBeInTheDocument());

        fireEvent.click(screen.getByText('IniciarPEA'));
        await waitFor(() => {
            expect(mockNavigate).toHaveBeenCalledWith('/documentacion/workspace/pea-oficial/pea-nuevo-1?edit=pea-oficial');
        });

        mockCrearPea.mockRejectedValueOnce({ response: { data: { message: 'Ya existe' } } });
        fireEvent.click(screen.getByText('IniciarPEA'));
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith('Error al Iniciar PEA', 'Ya existe', 'error');
        });

        fireEvent.click(screen.getByText('ContinuarPEA'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/workspace/pea-oficial/pea-uuid-1?edit=pea-oficial');

        fireEvent.click(screen.getByText('AbrirExp'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/expediente/99');

        fireEvent.click(screen.getByText('VerPort'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/mis-proyectos');
    });

    it('cubre DocenteAgendaWidget: filtra PEA/DOCUMENTO_ACTIVIDAD, ordena y navega', async () => {
        const hoyStr = format(new Date(), 'yyyy-MM-dd');
        const futuroStr = format(addDays(new Date(), 4), 'yyyy-MM-dd');
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

        mockGetEventosRango.mockResolvedValueOnce([
            { uuid: 'e-pea', titulo: 'Ignorado PEA', tipo_entidad_origen: 'PEA', fecha_inicio: hoyStr },
            { uuid: 'e-act', titulo: 'Ignorado Act', tipo_entidad_origen: 'DOCUMENTO_ACTIVIDAD', fecha_inicio: hoyStr },
            { uuid: 'e-ext', titulo: 'Enlace externo', tipo_entidad_origen: 'CALENDARIO_NORMATIVO', categoria_global: 'Normativo', fecha_inicio: futuroStr, url_accion: 'https://istpet.edu.ec' },
            { uuid: 'e-int', titulo: 'Entrega Hoy', tipo_entidad_origen: 'CALENDARIO_NORMATIVO', categoria_global: 'Carrera', fecha_inicio: hoyStr, url_accion: '/documentacion' },
        ]);

        render(<MemoryRouter><DocenteAgendaWidget /></MemoryRouter>);
        await waitFor(() => {
            expect(screen.getByText('Entrega Hoy')).toBeInTheDocument();
        });
        expect(screen.queryByText('Ignorado PEA')).not.toBeInTheDocument();
        expect(screen.queryByText('Ignorado Act')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Entrega Hoy'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion');

        fireEvent.click(screen.getByText('Enlace externo'));
        expect(openSpy).toHaveBeenCalledWith('https://istpet.edu.ec', '_blank');

        fireEvent.click(screen.getByText('Ver Calendario'));
        expect(mockNavigate).toHaveBeenCalledWith('/calendario');
        openSpy.mockRestore();
    });
});
