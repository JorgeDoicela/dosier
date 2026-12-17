import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SupervisionCurricularPage } from '../SupervisionCurricularPage';
import { documentPortfolioService } from '../../../services/documentPortfolioService';

vi.mock('../components/PeaSupervisionTray', () => ({
    PeaSupervisionTray: () => <div data-testid="pea-tray">PEA Tray</div>,
}));

vi.mock('../components/MultiDocumentSupervisionTray', () => ({
    MultiDocumentSupervisionTray: () => <div data-testid="multi-tray">Multi Tray</div>,
}));

vi.mock('../components/ScopeDocumentsPanel', () => ({
    ScopeDocumentsPanel: ({ title }: { title: string }) => <div data-testid="scope-panel">{title}</div>,
}));

vi.mock('../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getTemplateCatalog: vi.fn().mockResolvedValue([
            { code: 'INF_CARRERA', name: 'Informe de Carrera', scope_type: 'CARRERA', cardinality: 'SINGLE' },
        ]),
    },
}));

describe('SupervisionCurricularPage', () => {
    it('alterna entre las 3 pestañas sobre riel plano cuando existen plantillas de Gestión de Carrera', async () => {
        render(
            <MemoryRouter>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        expect(screen.getByTestId('pea-tray')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Portafolio Multi-Documento' }));
        expect(screen.getByTestId('multi-tray')).toBeInTheDocument();

        const gestionTab = await screen.findByRole('button', { name: 'Gestión de Carrera' });
        fireEvent.click(gestionTab);
        expect(screen.getByTestId('scope-panel')).toHaveTextContent('Documentos de Gestión de Carrera');

        fireEvent.click(screen.getByRole('button', { name: 'Programas de Estudio (PEA)' }));
        expect(screen.getByTestId('pea-tray')).toBeInTheDocument();
    });

    it('oculta Gestión de Carrera si no existen plantillas configuradas para ese ámbito', async () => {
        (documentPortfolioService.getTemplateCatalog as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
        render(
            <MemoryRouter>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByTestId('pea-tray')).toBeInTheDocument());
        expect(screen.queryByRole('button', { name: 'Gestión de Carrera' })).not.toBeInTheDocument();
    });
});
