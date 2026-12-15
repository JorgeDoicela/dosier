import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ExpedienteAsignaturaPage } from '../ExpedienteAsignaturaPage';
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
        getExpedientePortfolio: vi.fn(),
        createPortfolioInstance: vi.fn(),
        syncFromParent: vi.fn(),
    },
}));

const renderWithId = (id: string) =>
    render(
        <MemoryRouter initialEntries={[`/documentacion/expediente/${id}`]}>
            <Routes>
                <Route path="/documentacion/expediente/:idExpediente" element={<ExpedienteAsignaturaPage />} />
            </Routes>
        </MemoryRouter>
    );

describe('ExpedienteAsignaturaPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('muestra estado no encontrado cuando el idExpediente es inválido y permite volver', async () => {
        renderWithId('abc');

        await waitFor(() => expect(screen.getByText('Expediente no encontrado')).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Volver a Portafolio Docente' }));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/mis-proyectos');
    });

    it('muestra toast de error si falla la carga del expediente', async () => {
        (documentPortfolioService.getExpedientePortfolio as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('net'));
        renderWithId('42');

        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })));
        expect(screen.getByText('Expediente no encontrado')).toBeInTheDocument();
    });

    it('renderiza instrumentos 1:1 y 1:N, crea documentos, sincroniza herencia y abre instancias', async () => {
        const portfolioMock = {
            id_expediente: 42,
            id_periodo: '2026-1',
            id_carrera: 9,
            id_asignatura: 101,
            id_asignacion: 77,
            nombre_asignatura: 'Programación I',
            codigo_asignatura: 'SOF-101',
            nombre_carrera: 'Desarrollo de Software',
            documentos: [
                {
                    uuid: 'doc-pea',
                    template_code: 'PEA_OFICIAL',
                    workflow_state: 'Aprobado',
                    firmas_completadas: 3,
                    firmas_requeridas: 3,
                    sequence_number: 1,
                },
                {
                    uuid: 'doc-plan',
                    template_code: 'PLAN_ANALITICO',
                    workflow_state: 'Observado',
                    firmas_completadas: 0,
                    firmas_requeridas: 2,
                    has_parent_update: true,
                    sequence_number: 1,
                },
                {
                    uuid: 'doc-sil',
                    template_code: 'SILABO',
                    workflow_state: 'EnRevision',
                    firmas_completadas: 1,
                    firmas_requeridas: 2,
                    sequence_number: 1,
                },
                {
                    uuid: 'doc-ape-1',
                    template_code: 'GUIA_APE',
                    title: 'Guía APE #1',
                    workflow_state: 'Borrador',
                    firmas_completadas: 0,
                    firmas_requeridas: 1,
                    sequence_number: 1,
                },
            ],
            plantillas_disponibles: [
                { code: 'PEA_OFICIAL', name: 'PEA Oficial', cardinality: 'SINGLE', has_inheritance: false },
                { code: 'PLAN_ANALITICO', name: 'Plan Analítico', cardinality: 'SINGLE', has_inheritance: true, source_template_code: 'PEA_OFICIAL' },
                { code: 'SILABO', name: 'Sílabo', cardinality: 'SINGLE', has_inheritance: false },
                { code: 'GUIA_ESTUDIO', name: 'Guía de Estudio', cardinality: 'SINGLE', has_inheritance: true, source_template_code: 'PEA_OFICIAL' },
                { code: 'GUIA_APE', name: 'Guía APE', cardinality: 'MULTIPLE', has_inheritance: false },
                { code: 'RUBRICA', name: 'Rúbrica', cardinality: 'MULTIPLE', has_inheritance: false },
            ],
        };

        (documentPortfolioService.getExpedientePortfolio as ReturnType<typeof vi.fn>).mockResolvedValue(portfolioMock);
        (documentPortfolioService.syncFromParent as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({ success: true, fields_synced: 2 })
            .mockResolvedValueOnce({ success: false, error: 'Sin cambios' })
            .mockRejectedValueOnce(new Error('sync-err'));

        (documentPortfolioService.createPortfolioInstance as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({
                success: true,
                inherited_from_parent: true,
                document: { uuid: 'doc-new', template_code: 'GUIA_ESTUDIO' },
            })
            .mockResolvedValueOnce({ success: false, error: 'Ya existe' })
            .mockRejectedValueOnce(new Error('create-err'));

        renderWithId('42');

        await waitFor(() => expect(screen.getByText('Programación I')).toBeInTheDocument());
        expect(screen.getByText('Aprobado')).toBeInTheDocument();
        expect(screen.getByText('Con observaciones')).toBeInTheDocument();
        expect(screen.getByText('En revisión')).toBeInTheDocument();
        expect(screen.getByText('Sin iniciar')).toBeInTheDocument();
        expect(screen.getByText('Borrador')).toBeInTheDocument();
        expect(screen.getByText('Sin registros creados aún para esta asignatura.')).toBeInTheDocument();

        // Sincronizar desde padre: éxito, warning y error
        const syncBtn = screen.getByRole('button', { name: 'Sincronizar' });
        fireEvent.click(syncBtn);
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sincronización completada' })));

        fireEvent.click(syncBtn);
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sincronización no aplicada' })));

        fireEvent.click(syncBtn);
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error al sincronizar' })));

        // Abrir instancias existentes (1:1 y 1:N) y volver
        fireEvent.click(screen.getByRole('button', { name: 'Ver documento' }));
        fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
        fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
        fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
        fireEvent.click(screen.getByRole('button', { name: 'Volver a Portafolio Docente' }));
        expect(mockNavigate).toHaveBeenCalled();

        // Crear documento: éxito (con herencia), warning y error
        fireEvent.click(screen.getByRole('button', { name: 'Elaborar' }));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Documento creado' })));

        fireEvent.click(screen.getByRole('button', { name: 'Nueva Guía APE' }));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo crear el documento' })));

        fireEvent.click(screen.getByRole('button', { name: 'Nueva Rúbrica' }));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error al crear documento' })));
    });
});
