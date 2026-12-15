import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SupervisionCurricularPage } from '../SupervisionCurricularPage';

vi.mock('../components/PeaSupervisionTray', () => ({
    PeaSupervisionTray: () => <div data-testid="pea-tray">PEA Tray</div>,
}));

vi.mock('../components/MultiDocumentSupervisionTray', () => ({
    MultiDocumentSupervisionTray: () => <div data-testid="multi-tray">Multi Tray</div>,
}));

vi.mock('../components/ScopeDocumentsPanel', () => ({
    ScopeDocumentsPanel: ({ title }: { title: string }) => <div data-testid="scope-panel">{title}</div>,
}));

describe('SupervisionCurricularPage', () => {
    it('alterna entre las 3 pestañas sobre riel plano (PEA, Portafolio Multi-Documento y Gestión de Carrera)', () => {
        render(
            <MemoryRouter>
                <SupervisionCurricularPage />
            </MemoryRouter>
        );

        expect(screen.getByTestId('pea-tray')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Portafolio Multi-Documento' }));
        expect(screen.getByTestId('multi-tray')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Gestión de Carrera' }));
        expect(screen.getByTestId('scope-panel')).toHaveTextContent('Documentos de Gestión de Carrera');

        fireEvent.click(screen.getByRole('button', { name: 'Programas de Estudio (PEA)' }));
        expect(screen.getByTestId('pea-tray')).toBeInTheDocument();
    });
});
