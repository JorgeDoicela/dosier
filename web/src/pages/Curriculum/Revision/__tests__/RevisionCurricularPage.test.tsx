import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RevisionCurricularPage } from '../../RevisionCurricularPage';

const mockUseAuth = vi.fn();
const mockUseRevisionTecnica = vi.fn();

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => mockUseAuth(),
}));

vi.mock('../hooks/useRevisionTecnica', () => ({
    useRevisionTecnica: () => mockUseRevisionTecnica(),
}));

vi.mock('../components/InteractiveSections', () => ({
    InteractiveSections: ({ canAudit }: any) => (
        <div data-testid="interactive-sections">Interactive audit={String(canAudit)}</div>
    ),
}));

vi.mock('../components/GenericDocumentReviewSections', () => ({
    GenericDocumentReviewSections: ({ canAudit }: any) => (
        <div data-testid="generic-sections">Generic audit={String(canAudit)}</div>
    ),
}));

vi.mock('../components/RevisionHeader', () => ({
    RevisionHeader: ({ isReadonly, onOpenFinalizeModal }: any) => (
        <div data-testid="revision-header">
            Header readonly={String(isReadonly)}
            <button onClick={onOpenFinalizeModal}>Abrir dictamen</button>
        </div>
    ),
}));

vi.mock('../components/FinalizeAuditModal', () => ({
    FinalizeAuditModal: ({ isOpen, onAprobar, onDevolver }: any) => (
        isOpen ? (
            <div data-testid="finalize-modal">
                <button onClick={() => onAprobar('Ok', 'pass', 'DOSIER')}>Confirmar Aprobar</button>
                <button onClick={() => onDevolver('2026-06-01')}>Confirmar Devolver</button>
            </div>
        ) : null
    ),
}));

vi.mock('../components/AdminRevisionHistoryPanel', () => ({
    AdminRevisionHistoryPanel: () => <div data-testid="history-panel">History</div>,
}));

vi.mock('../components/PeaAiReviewerWidget', () => ({
    PeaAiReviewerWidget: ({ onNavigateToSection }: any) => (
        <div data-testid="ai-widget">
            <button onClick={() => onNavigateToSection('objetivo')}>Ir a objetivo</button>
        </div>
    ),
}));

vi.mock('../../../../components/Common/FullscreenLoader', () => ({
    FullscreenLoader: ({ message }: any) => <div data-testid="fullscreen-loader">{message}</div>,
}));

describe('RevisionCurricularPage', () => {
    const createMockState = (overrides: Record<string, any> = {}) => ({
        projectUuid: 'uuid-1',
        layout: {
            viewMode: 'interactive',
            setViewMode: vi.fn(),
            activeSection: 'datos_generales',
            setActiveSection: vi.fn(),
            activeCommentField: 'datos_generales',
            setActiveCommentField: vi.fn(),
            setIsRightSidebarOpen: vi.fn(),
            isFinalizeModalOpen: false,
            setIsFinalizeModalOpen: vi.fn(),
            isHeaderVisible: true,
            handleHeaderScroll: vi.fn(),
            ...(overrides.layout || {}),
        },
        commentsState: {
            comments: {
                objetivo: [{ id: 1, status: 'Pendiente', text: 'Ajustar', creadoEn: '', nombreUsuario: 'Coord' }],
            },
            isListening: false,
            saveCommentForSection: vi.fn(),
            removeCommentLocal: vi.fn(),
            handleStartListening: vi.fn(),
            ...(overrides.commentsState || {}),
        },
        data: {
            loading: false,
            project: { uuid: 'uuid-1', title: 'Base de Datos', status: 'EnRevision' },
            isPeaDocument: true,
            capabilities: null,
            templateCode: 'PEA_OFICIAL',
            templateName: 'PEA',
            templateSections: [],
            templateBlocks: [],
            docSnapshot: {},
            validationResult: null,
            investigadores: [],
            isHoursOk: true,
            teachersWithExceedingHours: [],
            submitting: false,
            pdfUrl: null,
            loadingPdf: false,
            rawPea: null,
            resolvedPeaUuid: 'uuid-1',
            resolvedInstanceUuid: 'inst-1',
            handleAprobar: vi.fn().mockResolvedValue(true),
            handleDevolver: vi.fn().mockResolvedValue(true),
            updateDatosGenerales: vi.fn(),
            updateSectionSnapshot: vi.fn(),
            ...(overrides.data || {}),
        },
        getSafeArray: vi.fn(() => []),
        getFieldCardClasses: vi.fn(() => ''),
        renderFieldStatusBadge: vi.fn(() => null),
        handleNavigateBack: vi.fn(),
    });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isCoordCarrera: true,
            isCoordAcad: false,
            isVicerrector: false,
        });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('muestra FullscreenLoader mientras carga o si no hay proyecto', () => {
        mockUseRevisionTecnica.mockReturnValue(createMockState({ data: { loading: true, project: null } }));
        render(<RevisionCurricularPage />);
        expect(screen.getByTestId('fullscreen-loader')).toHaveTextContent('Cargando revisión curricular...');
    });

    it('calcula isAuditActive usando capabilities para documentos no-PEA y renderiza GenericDocumentReviewSections', () => {
        mockUseRevisionTecnica.mockReturnValue(
            createMockState({
                data: {
                    isPeaDocument: false,
                    capabilities: {
                        es_aprobado: false,
                        puede_observar: true,
                        siguiente_estado: 'RevisadoCoord',
                    },
                    project: { uuid: 'inst-2', title: 'Plan Analítico', status: 'EnRevision' },
                },
            })
        );

        render(<RevisionCurricularPage />);
        expect(screen.getByTestId('generic-sections')).toHaveTextContent('Generic audit=true');
        expect(screen.queryByTestId('ai-widget')).not.toBeInTheDocument();
    });

    it('navega a la sección desde PeaAiReviewerWidget cambiando de vista y haciendo scroll', () => {
        const state = createMockState({
            layout: { viewMode: 'pdf' },
        });
        mockUseRevisionTecnica.mockReturnValue(state);

        const targetEl = document.createElement('textarea');
        targetEl.id = 'composer-textarea-objetivo';
        const scrollSpy = vi.fn();
        targetEl.scrollIntoView = scrollSpy;
        document.body.appendChild(targetEl);

        render(<RevisionCurricularPage />);

        fireEvent.click(screen.getByText('Ir a objetivo'));
        expect(state.layout.setViewMode).toHaveBeenCalledWith('interactive');
        expect(state.layout.setActiveCommentField).toHaveBeenCalledWith('objetivo');
        expect(state.layout.setActiveSection).toHaveBeenCalledWith('objetivo');

        vi.advanceTimersByTime(100);
        expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });

        document.body.removeChild(targetEl);
    });

    it('renderiza vista history y ejecuta aprobar/devolver en FinalizeAuditModal', async () => {
        const state = createMockState({
            layout: { viewMode: 'history', isFinalizeModalOpen: true },
        });
        mockUseRevisionTecnica.mockReturnValue(state);

        render(<RevisionCurricularPage />);
        expect(screen.getByTestId('history-panel')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Confirmar Aprobar'));
        await vi.runAllTimersAsync();
        expect(state.data.handleAprobar).toHaveBeenCalled();

        fireEvent.click(screen.getByText('Confirmar Devolver'));
        await vi.runAllTimersAsync();
        expect(state.data.handleDevolver).toHaveBeenCalledWith('2026-06-01');
    });
});
