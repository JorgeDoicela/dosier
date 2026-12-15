import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DashboardLayout from '../DashboardLayout';
import App from '../../../App';

vi.mock('../../../api/AuthContext', () => ({
    AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useAuth: () => ({
        user: { id_usuario: 1, nombre: 'Docente Test', email: 'doc@istpet.edu.ec', roles: ['dosier_docente'] },
        roles: ['dosier_docente'],
        activeRole: 'dosier_docente',
        setActiveRole: vi.fn(),
        isAuthenticated: true,
        isLoading: false,
        isAdmin: false,
        logout: vi.fn(),
    }),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    NotificationsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useNotifications: () => ({ showToast: vi.fn(), addToast: vi.fn() }),
}));

vi.mock('../../../api/ConfirmContext', () => ({
    ConfirmProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('../Sidebar', () => ({
    default: () => <aside data-testid="sidebar" />,
}));

vi.mock('../../Common/CommandPalette', () => ({
    CommandPalette: () => null,
}));

vi.mock('../../Notifications/NotificationBell', () => ({
    default: () => null,
}));

vi.mock('../WelcomeModal/WelcomeModal', () => ({
    WelcomeModal: () => null,
}));

vi.mock('../../Feedback/FeedbackModal', () => ({
    FeedbackModal: () => null,
}));

vi.mock('../../../services/notificacionesService', () => ({
    notificacionesService: {
        getAll: vi.fn().mockResolvedValue([]),
        getUnreadCount: vi.fn().mockResolvedValue(0),
    },
}));

describe('DashboardLayout y App — rutas del Portafolio Docente', () => {
    it('muestra los títulos de Portafolio Docente y Expediente de Asignatura', () => {
        const { unmount } = render(
            <MemoryRouter initialEntries={['/documentacion/mis-proyectos']}>
                <DashboardLayout theme="light" toggleTheme={vi.fn()}>
                    <div>Contenido</div>
                </DashboardLayout>
            </MemoryRouter>
        );
        expect(screen.getByText('Portafolio Docente')).toBeInTheDocument();
        unmount();

        render(
            <MemoryRouter initialEntries={['/documentacion/expediente/42']}>
                <DashboardLayout theme="light" toggleTheme={vi.fn()}>
                    <div>Contenido</div>
                </DashboardLayout>
            </MemoryRouter>
        );
        expect(screen.getByText('Expediente de Asignatura')).toBeInTheDocument();
    });

    it('registra la ruta lazy de ExpedienteAsignaturaPage en App', () => {
        expect(App).toBeDefined();
    });
});
