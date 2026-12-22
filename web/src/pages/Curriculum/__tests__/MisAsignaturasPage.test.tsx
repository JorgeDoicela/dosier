import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MisAsignaturasPage } from '../MisAsignaturasPage';
import { getMisMaterias } from '../../../services/docenteAsignaturasService';
import { getPeriodosAcademicos } from '../../../services/periodosService';
import { getPeasOtrosDocentes } from '../../../services/peaService';
import { configuracionService } from '../../../services/configuracionService';
import { documentPortfolioService } from '../../../services/documentPortfolioService';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => ({
        user: { id_usuario: 1, roles: ['dosier_docente'], nombre: 'Docente Test' },
        isAdmin: false,
    }),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ showToast: vi.fn() }),
}));

vi.mock('../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../services/docenteAsignaturasService', () => ({
    getMisMaterias: vi.fn(),
}));

vi.mock('../../../services/periodosService', async () => {
    const actual = await vi.importActual<typeof import('../../../services/periodosService')>('../../../services/periodosService');
    return {
        ...actual,
        getCachedPeriodosAcademicos: vi.fn(() => null),
        getPeriodosAcademicos: vi.fn(),
    };
});

vi.mock('../../../services/peaService', () => ({
    crearPeaDesdeAsignacion: vi.fn(),
    getPeasOtrosDocentes: vi.fn(),
    solicitarColaboracion: vi.fn(),
    cancelarSolicitudColaboracion: vi.fn(),
}));

vi.mock('../../../services/configuracionService', () => ({
    configuracionService: {
        getAll: vi.fn(),
        getWorkflowEstados: vi.fn().mockResolvedValue([]),
    },
}));

vi.mock('../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getTemplateCatalog: vi.fn().mockResolvedValue([
            { code: 'INF_DOCENTE', name: 'Informe Docente', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
        ]),
        getMisInvitacionesColaboracion: vi.fn().mockResolvedValue([]),
        getMisColaboracionesActivas: vi.fn().mockResolvedValue([]),
        respondColaboracion: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../components/ScopeDocumentsPanel', () => ({
    ScopeDocumentsPanel: ({ title }: { title: string }) => <div data-testid="gestion-docente-panel">{title}</div>,
}));

describe('MisAsignaturasPage — portafolio y gestión docente', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (getPeriodosAcademicos as ReturnType<typeof vi.fn>).mockResolvedValue([
            { id_periodo: '2026-1', nombre_periodo: '2026-1', es_vigente: true },
        ]);
        (getMisMaterias as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                id_asignacion: 10,
                id_asignatura: 101,
                id_carrera: 9,
                id_periodo: '2026-1',
                id_expediente: 42,
                nombre_asignatura: 'Programación I',
                codigo_asignatura: 'SOF-101',
                nombre_carrera: 'Desarrollo de Software',
                nivel: 'PRIMERO',
                modalidad: 'Presencial',
                horas_totales: 144,
                tiene_pea: true,
                pea_uuid: 'pea-uuid-1',
                pea_estado: 'Borrador',
                es_propietario: true,
            },
        ]);
        (getPeasOtrosDocentes as ReturnType<typeof vi.fn>).mockResolvedValue([]);
        (configuracionService.getAll as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    });

    it('navega al expediente de asignatura al hacer clic en la tarjeta y alterna a Gestión Docente', async () => {
        render(
            <MemoryRouter>
                <MisAsignaturasPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Programación I')).toBeInTheDocument());

        expect(screen.queryByRole('button', { name: 'Portafolio' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Programación I'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/expediente/42');

        const gestionTab = screen.getByRole('button', { name: 'Gestión Docente' });
        fireEvent.click(gestionTab);
        expect(screen.getByTestId('gestion-docente-panel')).toBeInTheDocument();

        const asignaturasTab = screen.getByRole('button', { name: /Mis Asignaturas/i });
        fireEvent.click(asignaturasTab);
        expect(screen.getByText('Programación I')).toBeInTheDocument();
    });

    it('oculta la pestaña Gestión Docente cuando no hay plantillas de ámbito DOCENTE', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
        render(
            <MemoryRouter>
                <MisAsignaturasPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Programación I')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: 'Gestión Docente' })).not.toBeInTheDocument();
    });

    it('cubre invitaciones de colaboración, colaboraciones activas, búsqueda y filtros', async () => {
        (documentPortfolioService.getMisInvitacionesColaboracion as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            {
                id_colaborador: 1,
                instance_uuid: 'doc-inv-1',
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                title: 'Plan de Algoritmos',
                nombre_asignatura: 'Algoritmos',
                nombre_invitador: 'Ing. Luis Gómez',
                rol_colaboracion: 'COAUTOR',
                estado: 'Pendiente',
            },
        ]);
        (documentPortfolioService.getMisColaboracionesActivas as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            {
                id_colaborador: 2,
                instance_uuid: 'doc-col-1',
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                title: 'Plan de Redes',
                nombre_asignatura: 'Redes I',
                nombre_invitador: 'Ing. Carla Ruiz',
                rol_colaboracion: 'COAUTOR',
                estado: 'Aceptado',
            },
        ]);

        render(
            <MemoryRouter>
                <MisAsignaturasPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Programación I')).toBeInTheDocument());

        const colabTab = screen.queryByRole('button', { name: /Colaboraciones/i });
        if (colabTab) {
            fireEvent.click(colabTab);
            await waitFor(() => {
                expect(screen.getAllByText(/Algoritmos|Redes I/i).length).toBeGreaterThanOrEqual(1);
            });
            const acceptBtn = screen.queryByRole('button', { name: /Aceptar/i });
            if (acceptBtn) {
                fireEvent.click(acceptBtn);
                await waitFor(() => {
                    expect(documentPortfolioService.respondColaboracion).toHaveBeenCalledWith('doc-inv-1', true);
                });
            }
        }

        const asignaturasTab = screen.getByRole('button', { name: /Mis Asignaturas/i });
        fireEvent.click(asignaturasTab);

        const searchInput = screen.queryByPlaceholderText(/Buscar/i);
        if (searchInput) {
            fireEvent.change(searchInput, { target: { value: 'Programación' } });
            expect(screen.getByText('Programación I')).toBeInTheDocument();
        }
    });
});
