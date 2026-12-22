import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RevisionHeader } from '../RevisionHeader';

const mockUseAuth = vi.fn();

vi.mock('../../../../../api/AuthContext', () => ({
    useAuth: () => mockUseAuth(),
}));

describe('RevisionHeader', () => {
    const baseProps = {
        projectTitle: 'Programación Web',
        projectUuid: 'uuid-1',
        projectStatus: 'EnRevision',
        templateCode: 'PEA_OFICIAL',
        isPeaDocument: true,
        viewMode: 'interactive' as const,
        setViewMode: vi.fn(),
        onNavigateBack: vi.fn(),
        onOpenFinalizeModal: vi.fn(),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isCoordCarrera: true,
            isCoordAcad: false,
            isVicerrector: false,
        });
    });

    it('muestra la pestaña de PEA y el botón de dictamen para coordinador de carrera', () => {
        render(<RevisionHeader {...baseProps} />);

        expect(screen.getByText('Revisión del PEA')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Evaluar (Coordinación de Carrera)' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
        expect(baseProps.onNavigateBack).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByText('Documento oficial PDF'));
        expect(baseProps.setViewMode).toHaveBeenCalledWith('pdf');

        fireEvent.click(screen.getByText('Historial y firmas'));
        expect(baseProps.setViewMode).toHaveBeenCalledWith('history');

        fireEvent.click(screen.getByRole('button', { name: 'Evaluar (Coordinación de Carrera)' }));
        expect(baseProps.onOpenFinalizeModal).toHaveBeenCalledTimes(1);
    });

    it('adapta la etiqueta y estado para documentos no-PEA y alterna tema', () => {
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isCoordCarrera: false,
            isCoordAcad: false,
            isVicerrector: true,
        });

        render(
            <RevisionHeader
                {...baseProps}
                isPeaDocument={false}
                templateCode="PLAN_ANALITICO"
                projectStatus="Borrador"
                viewMode="pdf"
            />
        );

        expect(screen.getByText('Revisión del documento')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Legalizar y dictaminar' })).toBeInTheDocument();

        const themeBtn = screen.getByRole('button', { name: 'Alternar tema' });
        fireEvent.click(themeBtn);
        expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    it('muestra insignias de solo lectura según estado del documento', () => {
        const { rerender } = render(
            <RevisionHeader {...baseProps} isReadonly={true} projectStatus="Observado" />
        );
        expect(screen.getByText('Devuelto para subsanación')).toBeInTheDocument();

        rerender(<RevisionHeader {...baseProps} isReadonly={true} projectStatus="Aprobado" />);
        expect(screen.getByText('Aprobado')).toBeInTheDocument();

        rerender(<RevisionHeader {...baseProps} isReadonly={true} projectStatus="Borrador" />);
        expect(screen.getByText('Borrador en formulación')).toBeInTheDocument();

        rerender(<RevisionHeader {...baseProps} isReadonly={true} projectStatus="RevisadoCoord" />);
        expect(screen.getByText('Modo consulta')).toBeInTheDocument();
    });
});
