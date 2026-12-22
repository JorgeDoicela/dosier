import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SupervisionExpedientesTray } from '../SupervisionExpedientesTray';
import { documentPortfolioService } from '../../../../services/documentPortfolioService';

const mockNavigate = vi.fn();
const mockShowToast = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ showToast: mockShowToast }),
}));

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => ({
        activeRole: 'dosier_coord_carrera',
        isAdmin: false,
        isVicerrector: false,
        isCoordAcad: false,
        isCoordCarrera: true,
    }),
}));

vi.mock('../../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: () => ({
        periodos: [{ id_periodo: '2026A', detalle: 'OCTUBRE 2026 - MARZO 2027' }],
        periodoActivo: { id_periodo: '2026A', detalle: 'OCTUBRE 2026 - MARZO 2027' },
        loading: false,
    }),
}));

vi.mock('../../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getTemplateCatalog: vi.fn(),
        getSupervisionExpedientes: vi.fn(),
    },
}));

describe('SupervisionExpedientesTray', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
            { code: 'PEA_OFICIAL', name: 'Programa de Estudio (PEA)', scope_type: 'ASIGNATURA', cardinality: 'SINGLE', version: 1, requires_signature: true, has_inheritance: false },
            { code: 'PLAN_ANALITICO', name: 'Plan Analítico', scope_type: 'ASIGNATURA', cardinality: 'SINGLE', version: 1, requires_signature: true, has_inheritance: true },
        ]);
        (documentPortfolioService.getSupervisionExpedientes as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                id_expediente: 77,
                uuid_expediente: 'exp-77',
                id_periodo: '2026A',
                id_carrera: 5,
                nombre_carrera: 'Desarrollo de Software',
                id_asignatura: 12,
                nombre_asignatura: 'SGBD I',
                codigo_asignatura: 'SOF-02-01',
                nivel: 'SEGUNDO',
                modalidad: 'Presencial',
                paralelo: 'A',
                nombre_docente: 'Wilfrido Quinto',
                total_plantillas_requeridas: 2,
                total_documentos: 2,
                pendientes_revision: 2,
                observados: 0,
                aprobados: 0,
                borradores: 0,
                ultima_actualizacion: '2026-10-01T10:00:00Z',
                documentos: [
                    {
                        uuid: 'inst-pea-77',
                        template_code: 'PEA_OFICIAL',
                        template_name: 'Programa de Estudio (PEA)',
                        scope_type: 'ASIGNATURA',
                        sequence_number: 1,
                        title: 'SGBD I',
                        workflow_state: 'EnRevision',
                        nombre_asignatura: 'SGBD I',
                        nombre_carrera: 'Desarrollo de Software',
                        nombre_docente: 'Wilfrido Quinto',
                        firmas_completadas: 1,
                        firmas_requeridas: 4,
                        updated_at: '2026-10-01T10:00:00Z',
                        id_expediente: 77,
                        nivel: 'SEGUNDO',
                    },
                    {
                        uuid: 'inst-plan-77',
                        template_code: 'PLAN_ANALITICO',
                        template_name: 'Plan Analítico',
                        scope_type: 'ASIGNATURA',
                        sequence_number: 1,
                        title: 'SGBD I',
                        workflow_state: 'EnRevision',
                        nombre_asignatura: 'SGBD I',
                        nombre_carrera: 'Desarrollo de Software',
                        nombre_docente: 'Wilfrido Quinto',
                        firmas_completadas: 1,
                        firmas_requeridas: 2,
                        updated_at: '2026-10-01T11:00:00Z',
                        id_expediente: 77,
                        nivel: 'SEGUNDO',
                    },
                ],
            },
        ]);
    });

    it('agrupa expedientes por semestre, abre el expediente en modo revisión y permite alternar a vista Por documento', async () => {
        render(
            <MemoryRouter>
                <SupervisionExpedientesTray />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('SGBD I')).toBeInTheDocument());
        expect(screen.getByRole('heading', { name: 'Segundo Semestre' })).toBeInTheDocument();
        expect(screen.getByText('2 por revisar')).toBeInTheDocument();

        fireEvent.click(screen.getByText('SGBD I'));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/expediente/77?mode=revision');

        fireEvent.click(screen.getByRole('button', { name: 'Por documento' }));
        const revisarBtns = screen.getAllByRole('button', { name: 'Revisar' });
        expect(revisarBtns.length).toBe(2);

        fireEvent.click(revisarBtns[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/revision/inst-plan-77');
    });
});
