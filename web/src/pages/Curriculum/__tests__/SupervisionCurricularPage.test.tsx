import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SupervisionCurricularPage } from '../SupervisionCurricularPage';
import { documentPortfolioService } from '../../../services/documentPortfolioService';

vi.mock('../components/SupervisionExpedientesTray', () => ({
    SupervisionExpedientesTray: () => <div data-testid="expedientes-tray">Expedientes Tray</div>,
}));

vi.mock('../components/ScopeDocumentsPanel', () => ({
    ScopeDocumentsPanel: ({ title }: { title: string }) => <div data-testid="scope-panel">{title}</div>,
}));

vi.mock('../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getTemplateCatalog: vi.fn(),
    },
}));

describe('SupervisionCurricularPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockImplementation(
            async (scopeType?: string) => {
                if (scopeType === 'CARRERA') {
                    return [{ code: 'INF_CARRERA', name: 'Informe de Carrera', scope_type: 'CARRERA', cardinality: 'SINGLE' }];
                }
                return [];
            }
        );
    });

    it('renderiza la bandeja unificada de Expedientes de Asignatura y alterna con Gestión de Carrera sobre riel plano', async () => {
        render(
            <MemoryRouter>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        expect(screen.getByTestId('expedientes-tray')).toBeInTheDocument();

        const gestionTab = await screen.findByRole('button', { name: 'Gestión de Carrera' });
        fireEvent.click(gestionTab);
        expect(screen.getByTestId('scope-panel')).toHaveTextContent('Documentos de Gestión de Carrera');

        fireEvent.click(screen.getByRole('button', { name: 'Expedientes de Asignatura' }));
        expect(screen.getByTestId('expedientes-tray')).toBeInTheDocument();
    });

    it('oculta las pestañas de otros ámbitos si solo existen documentos de asignatura', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([]);
        render(
            <MemoryRouter>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByTestId('expedientes-tray')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: 'Gestión de Carrera' })).not.toBeInTheDocument();
    });

    it('permite navegar a Documentos Docentes e Institucional cuando existen plantillas', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockImplementation(
            async (scopeType?: string) => {
                if (scopeType === 'DOCENTE') {
                    return [{ code: 'INF_DOC', name: 'Informe Docente', scope_type: 'DOCENTE', cardinality: 'SINGLE' }];
                }
                if (scopeType === 'INSTITUCIONAL') {
                    return [{ code: 'INF_INST', name: 'Informe Institucional', scope_type: 'INSTITUCIONAL', cardinality: 'SINGLE' }];
                }
                return [];
            }
        );

        render(
            <MemoryRouter>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        const docenteTab = await screen.findByRole('button', { name: 'Documentos Docentes' });
        fireEvent.click(docenteTab);
        expect(screen.getByTestId('scope-panel')).toHaveTextContent('Documentos de Ámbito Docente');

        const instTab = screen.getByRole('button', { name: 'Institucional' });
        fireEvent.click(instTab);
        expect(screen.getByTestId('scope-panel')).toHaveTextContent('Documentos Institucionales');
    });

    it('maneja errores en la consulta de catálogos sin romper la vista', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('network error'));

        render(
            <MemoryRouter initialEntries={['/documentacion?tab=docente']}>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByTestId('expedientes-tray')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: 'Documentos Docentes' })).not.toBeInTheDocument();
    });
});
