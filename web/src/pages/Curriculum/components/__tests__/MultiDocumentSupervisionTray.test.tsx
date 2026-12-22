import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MultiDocumentSupervisionTray } from '../MultiDocumentSupervisionTray';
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

vi.mock('../../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getPortfolioAnalytics: vi.fn(),
        getPortfolioTray: vi.fn(),
    },
}));

describe('MultiDocumentSupervisionTray', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('carga analíticas y bandeja, filtra por plantilla/estado y abre documentos', async () => {
        (documentPortfolioService.getPortfolioAnalytics as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                scope_type: 'ASIGNATURA',
                total: 4,
                borrador: 1,
                en_revision: 1,
                observado: 1,
                aprobado: 1,
            },
        ]);
        (documentPortfolioService.getPortfolioTray as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                uuid: 'u-1',
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                title: 'Plan Analítico SOF-101',
                scope_type: 'ASIGNATURA',
                workflow_state: 'Aprobado',
                sequence_number: 2,
                firmas_completadas: 2,
                firmas_requeridas: 2,
                nombre_asignatura: 'Programación I',
                nombre_carrera: 'Software',
                nombre_docente: 'Docente A',
                id_periodo: '2026-1',
            },
            {
                uuid: 'u-2',
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                title: '',
                scope_type: 'ASIGNATURA',
                workflow_state: 'Observado',
                sequence_number: 1,
                firmas_completadas: 0,
                firmas_requeridas: 1,
            },
            {
                uuid: 'u-3',
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                title: 'Doc Rev',
                scope_type: 'ASIGNATURA',
                workflow_state: 'EnRevision',
                sequence_number: 1,
                firmas_completadas: 1,
                firmas_requeridas: 2,
            },
            {
                uuid: 'u-4',
                template_code: 'PLAN_ANALITICO',
                template_name: 'Plan Analítico',
                title: 'Doc Borrador',
                scope_type: 'ASIGNATURA',
                workflow_state: 'Borrador',
                sequence_number: 1,
                firmas_completadas: 0,
                firmas_requeridas: 1,
            },
        ]);

        render(
            <MemoryRouter>
                <MultiDocumentSupervisionTray />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Plan Analítico SOF-101')).toBeInTheDocument());
        expect(screen.getAllByText('Observado').length).toBeGreaterThan(0);
        expect(screen.getAllByText('En revisión').length).toBeGreaterThan(0);

        // Click en fila de analíticas para activar/desactivar filtro
        const analyticsRow = screen.getAllByText('Plan Analítico')[0].closest('tr')!;
        fireEvent.click(analyticsRow);
        await waitFor(() =>
            expect(documentPortfolioService.getPortfolioTray).toHaveBeenCalledWith(
                expect.objectContaining({ templateCode: 'PLAN_ANALITICO' })
            )
        );
        fireEvent.click(analyticsRow);

        // Cambiar select de plantilla y botón de estado
        fireEvent.change(screen.getByLabelText('Filtrar por tipo de documento'), {
            target: { value: 'PLAN_ANALITICO' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'En revisión' }));

        await waitFor(() =>
            expect(documentPortfolioService.getPortfolioTray).toHaveBeenCalledWith({
                templateCode: 'PLAN_ANALITICO',
                workflowState: 'EnRevision',
            })
        );

        fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[0]);
        expect(mockNavigate).toHaveBeenCalled();
    });

    it('muestra mensaje vacío y toast de error si falla la consulta', async () => {
        (documentPortfolioService.getPortfolioAnalytics as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('err'));
        (documentPortfolioService.getPortfolioTray as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);

        render(
            <MemoryRouter>
                <MultiDocumentSupervisionTray />
            </MemoryRouter>
        );

        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })));
        expect(screen.getByText('No existen documentos registrados para los filtros seleccionados.')).toBeInTheDocument();
    });

    it('formatea todos los ámbitos en la matriz, filtra por búsqueda de texto y permite seleccionar filas individuales', async () => {
        (documentPortfolioService.getPortfolioAnalytics as ReturnType<typeof vi.fn>).mockResolvedValue([
            { template_code: 'T_DOC', template_name: 'Informe Docente', scope_type: 'DOCENTE', total: 1, borrador: 1, en_revision: 0, observado: 0, aprobado: 0 },
            { template_code: 'T_CAR', template_name: 'Informe Carrera', scope_type: 'CARRERA', total: 1, borrador: 0, en_revision: 1, observado: 0, aprobado: 0 },
            { template_code: 'T_INS', template_name: 'Plan Institucional', scope_type: 'INSTITUCIONAL', total: 1, borrador: 0, en_revision: 0, observado: 0, aprobado: 1 },
            { template_code: 'T_OTR', template_name: 'Documento Especial', scope_type: 'PERSONALIZADO', total: 1, borrador: 0, en_revision: 0, observado: 1, aprobado: 0 },
        ]);
        (documentPortfolioService.getPortfolioTray as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                uuid: 'u-alpha',
                template_code: 'T_DOC',
                template_name: 'Informe Docente',
                title: 'Informe Alfa',
                scope_type: 'DOCENTE',
                workflow_state: 'Borrador',
                sequence_number: 1,
                firmas_completadas: 0,
                firmas_requeridas: 1,
                nombre_docente: 'Ana Pérez',
            },
            {
                uuid: 'u-beta',
                template_code: 'T_CAR',
                template_name: 'Informe Carrera',
                title: 'Informe Beta',
                scope_type: 'CARRERA',
                workflow_state: 'EnRevision',
                sequence_number: 1,
                firmas_completadas: 1,
                firmas_requeridas: 2,
                nombre_carrera: 'Software',
            },
        ]);

        render(
            <MemoryRouter>
                <MultiDocumentSupervisionTray />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Informe Alfa')).toBeInTheDocument());
        expect(screen.getByText('Docente')).toBeInTheDocument();
        expect(screen.getByText('Carrera')).toBeInTheDocument();
        expect(screen.getByText('Institucional')).toBeInTheDocument();
        expect(screen.getByText('PERSONALIZADO')).toBeInTheDocument();

        // Filtrar por texto de búsqueda
        const searchInput = screen.getByPlaceholderText('Buscar por documento, asignatura, docente o carrera...');
        fireEvent.change(searchInput, { target: { value: 'Ana Pérez' } });

        expect(screen.getByText('Informe Alfa')).toBeInTheDocument();
        expect(screen.queryByText('Informe Beta')).not.toBeInTheDocument();

        // Seleccionar checkbox individual
        const rowCheckbox = screen.getByLabelText('Seleccionar Informe Docente');
        fireEvent.click(rowCheckbox);
        expect(rowCheckbox).toBeChecked();
    });
});
