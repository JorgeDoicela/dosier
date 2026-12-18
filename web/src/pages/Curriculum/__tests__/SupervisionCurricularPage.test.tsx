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
});
