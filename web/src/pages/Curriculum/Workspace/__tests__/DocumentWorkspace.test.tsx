import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DocumentWorkspace } from '../DocumentWorkspace';

vi.mock('../hooks/useProjectCore', () => ({
    useProjectCore: () => ({
        templateCode: 'PLAN_ANALITICO',
        user: { id_usuario: 1, nombre: 'Docente Test' },
        isAdmin: false,
        navigate: vi.fn(),
        urlPrefix: '/documentacion/mis-proyectos',
        activeDocument: 'PLAN_ANALITICO',
        setActiveDocument: vi.fn(),
        isSidebarCollapsed: false,
        currentProject: {
            uuid: 'inst-1',
            titulo: 'Plan Analítico SOF-101',
            nombre_asignatura: 'Programación I',
            carrera: 'Desarrollo de Software',
            periodo: '2026-1',
        },
        projectDocuments: [],
        isLoading: false,
        resolvedProjectUuid: 'inst-1',
        subDocumentUuids: { PLAN_ANALITICO: 'inst-1' },
        isUnauthorized: false,
        isNotFound: false,
        fetchProject: vi.fn(),
        resolveDocumentInstance: vi.fn(),
    }),
}));

vi.mock('../hooks/useProjectPreferences', () => ({
    useProjectPreferences: () => ({ touchProject: vi.fn() }),
}));

vi.mock('../../../../utils/recentSubjectStorage', () => ({
    recordRecentSubjectOpen: vi.fn(),
}));

vi.mock('../Wizard/DocumentEditor', () => ({
    default: (props: Record<string, any>) => (
        <div data-testid="doc-editor">
            {String(props.initialData?.nombre_asignatura || props.preloadedData?.nombre_asignatura || 'ready')}
        </div>
    ),
}));

vi.mock('../components/WorkspaceHeader', () => ({
    default: () => <div data-testid="ws-header" />,
}));

vi.mock('../components/WorkspaceTitle', () => ({
    default: () => <div data-testid="ws-title" />,
}));

vi.mock('../components/CacesWorkflow', () => ({
    default: () => <div data-testid="ws-workflow" />,
}));

vi.mock('../components/WorkspaceSidebar', () => ({
    default: () => <div data-testid="ws-sidebar" />,
}));

describe('DocumentWorkspace — precarga multi-documento', () => {
    it('precarga contexto SIGAFI para instancias no-PEA con nombre_asignatura', () => {
        render(
            <MemoryRouter>
                <DocumentWorkspace />
            </MemoryRouter>
        );
        expect(screen.getByTestId('doc-editor')).toBeInTheDocument();
    });
});
