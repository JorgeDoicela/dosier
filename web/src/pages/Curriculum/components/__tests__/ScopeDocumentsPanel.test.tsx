import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ScopeDocumentsPanel } from '../ScopeDocumentsPanel';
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
        getTemplateCatalog: vi.fn(),
        getScopeDocuments: vi.fn(),
        createPortfolioInstance: vi.fn(),
    },
}));

describe('ScopeDocumentsPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renderiza estados (Aprobado, Observado, EnRevision, Borrador, Sin iniciar) y navega al continuar o elaborar', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            { code: 'TPL_APR', name: 'Plantilla Aprobada', description: 'Desc 1', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
            { code: 'TPL_OBS', name: 'Plantilla Observada', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
            { code: 'TPL_REV', name: 'Plantilla Revision', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
            { code: 'TPL_BOR', name: 'Plantilla Borrador', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
            { code: 'TPL_NEW', name: 'Plantilla Nueva', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
        ]);
        (documentPortfolioService.getScopeDocuments as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            { uuid: 'u-apr', template_code: 'TPL_APR', workflow_state: 'Aprobado', firmas_completadas: 2, firmas_requeridas: 2 },
            { uuid: 'u-obs', template_code: 'TPL_OBS', workflow_state: 'Observado', firmas_completadas: 0, firmas_requeridas: 1 },
            { uuid: 'u-rev', template_code: 'TPL_REV', workflow_state: 'EnRevision', firmas_completadas: 1, firmas_requeridas: 2 },
            { uuid: 'u-bor', template_code: 'TPL_BOR', workflow_state: 'Borrador', firmas_completadas: 0, firmas_requeridas: 1 },
        ]);
        (documentPortfolioService.createPortfolioInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            success: true,
            document: { uuid: 'u-new', template_code: 'TPL_NEW' },
        });

        render(
            <MemoryRouter>
                <ScopeDocumentsPanel scopeType="DOCENTE" idPeriodo="P2026" idCarrera={9} title="Gestión Docente" />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Plantilla Aprobada')).toBeInTheDocument());
        expect(screen.getByText('Aprobado')).toBeInTheDocument();
        expect(screen.getByText('Con observaciones')).toBeInTheDocument();
        expect(screen.getByText('En revisión')).toBeInTheDocument();
        expect(screen.getByText('Borrador')).toBeInTheDocument();
        expect(screen.getByText('Sin iniciar')).toBeInTheDocument();

        fireEvent.click(screen.getAllByRole('button', { name: 'Continuar' })[0]);
        expect(mockNavigate).toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Elaborar' }));
        await waitFor(() => expect(documentPortfolioService.createPortfolioInstance).toHaveBeenCalled());
        expect(mockNavigate).toHaveBeenCalledTimes(2);
    });

    it('muestra estado vacío, advertencia de negocio y manejo de errores en carga y creación', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('fail'));
        (documentPortfolioService.getScopeDocuments as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);

        const { unmount } = render(
            <MemoryRouter>
                <ScopeDocumentsPanel scopeType="CARRERA" title="Gestión de Carrera" />
            </MemoryRouter>
        );

        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })));
        expect(screen.getByText('No hay plantillas institucionales configuradas para este ámbito.')).toBeInTheDocument();
        unmount();

        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            { code: 'TPL_ERR', name: 'Plantilla Error', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
        ]);
        (documentPortfolioService.getScopeDocuments as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
        (documentPortfolioService.createPortfolioInstance as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({ success: false, error: 'Duplicado' })
            .mockRejectedValueOnce(new Error('boom'));

        render(
            <MemoryRouter>
                <ScopeDocumentsPanel scopeType="DOCENTE" title="Gestión Docente" />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Plantilla Error')).toBeInTheDocument());

        fireEvent.click(screen.getByRole('button', { name: 'Elaborar' }));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' })));

        fireEvent.click(screen.getByRole('button', { name: 'Elaborar' }));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error al crear documento' })));
    });

    it('en modo readOnly oculta Elaborar y muestra Ver documento / Solo lectura', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            { code: 'TPL_HIST', name: 'Plantilla Histórica', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
            { code: 'TPL_EMPTY', name: 'Plantilla Sin Registro', scope_type: 'DOCENTE', cardinality: 'SINGLE' },
        ]);
        (documentPortfolioService.getScopeDocuments as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            {
                uuid: 'doc-hist-1',
                template_code: 'TPL_HIST',
                workflow_state: 'Borrador',
                firmas_completadas: 0,
                firmas_requeridas: 1,
            },
        ]);

        render(
            <MemoryRouter>
                <ScopeDocumentsPanel scopeType="DOCENTE" title="Gestión Docente" readOnly />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Plantilla Histórica')).toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Ver documento' })).toBeInTheDocument();
        expect(screen.getByText('Solo lectura')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Elaborar' })).not.toBeInTheDocument();
    });

    it('en modo reviewMode muestra botones Revisar y Ver en editor y navega a la ruta de revisión', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            { code: 'INF_CARRERA', name: 'Informe de Carrera', scope_type: 'CARRERA', cardinality: 'SINGLE' },
        ]);
        (documentPortfolioService.getScopeDocuments as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
            {
                uuid: 'doc-rev-1',
                template_code: 'INF_CARRERA',
                workflow_state: 'EnRevision',
                firmas_completadas: 1,
                firmas_requeridas: 2,
            },
        ]);

        render(
            <MemoryRouter>
                <ScopeDocumentsPanel scopeType="CARRERA" title="Documentos de Gestión de Carrera" reviewMode />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Informe de Carrera')).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Revisar' }));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion/revision/doc-rev-1');

        fireEvent.click(screen.getByRole('button', { name: 'Ver en editor' }));
        expect(mockNavigate).toHaveBeenCalledTimes(2);
    });
});
