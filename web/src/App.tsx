// =============================================================================
// DOSIER Web (React 18 + Vite + TypeScript + Geist UI) - ISTPET SPA
// =============================================================================
import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, Outlet, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './api/AuthContext';
import { NotificationsProvider } from './api/NotificationsContext';
import { ConfirmProvider } from './api/ConfirmContext';
import { FullscreenLoader } from './components/Common/FullscreenLoader';

// ─── Lazy imports: cada página se carga solo cuando se necesita ───────────────
const DashboardLayout        = lazy(() => import('./components/Layout/DashboardLayout'));
const UsersPage              = lazy(() => import('./pages/Admin/UsersPage'));
const Dashboard              = lazy(() => import('./pages/Dashboard/Dashboard'));
const Landing                = lazy(() => import('./pages/Landing/Landing'));
const Login                  = lazy(() => import('./pages/Login/Login'));
const MicrosoftCallback      = lazy(() => import('./pages/Login/MicrosoftCallback'));
const RecuperarContrasenia   = lazy(() => import('./pages/Login/RecuperarContrasenia'));
const VerContrasenia         = lazy(() => import('./pages/Login/VerContrasenia'));
// Dominio Curricular y Gestión de Documentos Docentes (PEA / ISTPET)
const SupervisionCurricularPage = lazy(() => import('./pages/Curriculum/SupervisionCurricularPage'));
const MisAsignaturasPage        = lazy(() => import('./pages/Curriculum/MisAsignaturasPage'));
const DocumentWorkspace         = lazy(() => import('./pages/Curriculum/Workspace/DocumentWorkspace'));
const RevisionCurricularPage    = lazy(() => import('./pages/Curriculum/RevisionCurricularPage'));
const MonitoreoCurricularPage   = lazy(() => import('./pages/Curriculum/MonitoreoCurricularPage'));
const SalaCarreraPage           = lazy(() => import('./pages/Curriculum/SalaCarrera/SalaCarreraPage'));
const GestionCarreraPage        = lazy(() => import('./pages/Curriculum/GestionCarrera/GestionCarreraPage'));
const AuditPage              = lazy(() => import('./pages/Admin/AuditPage'));
const VerifyDocument         = lazy(() => import('./pages/Public/VerifyDocument'));
const AnalyticsPage          = lazy(() => import('./pages/Analytics/AnalyticsPage'));
const NotificationsPage      = lazy(() => import('./pages/Notificaciones/NotificationsPage'));
const EmailEnginePage        = lazy(() => import('./pages/Admin/Emails/EmailEnginePage'));
const SettingsPage           = lazy(() => import('./pages/Settings/SettingsPage'));
const LopdpConsentPage       = lazy(() => import('./pages/Lopdp/LopdpConsentPage'));
const LopdpAdminPage         = lazy(() => import('./pages/Lopdp/LopdpAdminPage'));
const CalendarioPage         = lazy(() => import('./pages/Calendario/CalendarioPage').then(m => ({ default: m.CalendarioPage })));
const ResetAlertPage         = lazy(() => import('./pages/Auth/ResetAlertPage'));
const DocumentMaintenancePage = lazy(() => import('./pages/Admin/DocumentMaintenancePage'));
const DocumentTemplatesPage   = lazy(() => import('./pages/Admin/Templates/DocumentTemplatesPage'));
const AdminFeedbackPage       = lazy(() => import('./pages/Admin/Feedback/AdminFeedbackPage').then(m => ({ default: m.AdminFeedbackPage })));
const UserFeedbackPage        = lazy(() => import('./pages/Feedback/UserFeedbackPage').then(m => ({ default: m.UserFeedbackPage })));
const SolicitudesPage         = lazy(() => import('./pages/Solicitudes/SolicitudesPage'));
const ExpedienteAsignaturaPage = lazy(() => import('./pages/Curriculum/Expediente/ExpedienteAsignaturaPage').then(m => ({ default: m.ExpedienteAsignaturaPage })));

// ─── Fallback de carga ────────────────────────────────────────────────────────
const PageLoader = () => (
    <FullscreenLoader />
);

// ─── Guards de ruta ───────────────────────────────────────────────────────────
const RedirectPreserveSearch = ({ to }: { to: string }) => {
    const location = useLocation();
    return <Navigate to={`${to}${location.search}`} replace />;
};

const RedirectVerifyCode = () => {
    const { code } = useParams<{ code: string }>();
    const location = useLocation();
    return <Navigate to={`/verificacion/${code || ''}${location.search}`} replace />;
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
    const { isAuthenticated, isLoading, user } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return <PageLoader />;
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    // Intercept user if LOPDP terms have not been accepted yet
    if (user?.acepto_lopdp === false && location.pathname !== '/consentimiento-lopdp') {
        return <Navigate to="/consentimiento-lopdp" replace />;
    }

    // Redirect user to dashboard if trying to go back to consent screen after accepting
    if (user?.acepto_lopdp === true && location.pathname === '/consentimiento-lopdp') {
        return <Navigate to="/dashboard" replace />;
    }

    return <>{children}</>;
};

const AuthenticatedRedirect = ({ children }: { children: React.ReactNode }) => {
    const { isAuthenticated, isLoading } = useAuth();
    if (isLoading) return null;
    if (isAuthenticated) return <Navigate to="/dashboard" replace />;
    return <>{children}</>;
};

const AdminRoute = ({ children }: { children: React.ReactNode }) => {
    const { isAuthenticated, isLoading, isAdmin } = useAuth();
    if (isLoading) return null;

    if (!isAuthenticated || !isAdmin) {
        return <Navigate to="/dashboard" replace />;
    }
    return <>{children}</>;
};

const PermissionRoute = ({ children, module, op }: { children: React.ReactNode; module: string; op: string }) => {
    const { isAuthenticated, isLoading, hasPermission, isAdmin } = useAuth();
    if (isLoading) return null;

    if (!isAuthenticated || (!isAdmin && !hasPermission(module, op))) {
        return <Navigate to="/dashboard" replace />;
    }
    return <>{children}</>;
};

export const RoleRoute = ({ children, allowedRoles }: { children: React.ReactNode; allowedRoles: string[] }) => {
    const { isAuthenticated, isLoading, isAdmin, isDocente, isCoordCarrera, isCoordAcad, isVicerrector, isEstudiante, roles, activeRole } = useAuth();

    if (isLoading) {
        return <PageLoader />;
    }

    if (!isAuthenticated) return <Navigate to="/login" replace />;

    if (allowedRoles.includes('ANY')) return <>{children}</>;

    const effectiveRole = activeRole || (
        isAdmin ? 'dosier_admin' :
        isVicerrector ? 'dosier_vicerrector' :
        isCoordAcad ? 'dosier_coord_acad' :
        isCoordCarrera ? 'dosier_coord_carrera' :
        isDocente ? 'dosier_docente' : ''
    );

    const isVicerrectorMode = effectiveRole === 'dosier_vicerrector' || (isVicerrector && effectiveRole !== 'dosier_admin');

    // Regla institucional: El Vicerrector no participa en Salas Curriculares ni realiza documentos
    if (isVicerrectorMode && !allowedRoles.includes('dosier_vicerrector')) {
        return <Navigate to="/documentacion" replace />;
    }

    if (isAdmin && effectiveRole === 'dosier_admin') return <>{children}</>;

    if (allowedRoles.includes(effectiveRole)) return <>{children}</>;

    if (!isVicerrectorMode) {
        if (roles.some(r => allowedRoles.map(a => a.toLowerCase()).includes(r.toLowerCase()))) return <>{children}</>;
        if (isDocente && allowedRoles.includes('dosier_docente')) return <>{children}</>;
        if (isCoordCarrera && allowedRoles.includes('dosier_coord_carrera')) return <>{children}</>;
        if (isCoordAcad && allowedRoles.includes('dosier_coord_acad')) return <>{children}</>;
        if (isVicerrector && allowedRoles.includes('dosier_vicerrector')) return <>{children}</>;
        if (isEstudiante && allowedRoles.includes('DOSIER_ESTUDIANTE')) return <>{children}</>;
    }

    return <Navigate to="/dashboard" replace />;
};

const AuthorRoute = ({ children }: { children: React.ReactNode }) => {
    const { isAuthenticated, isLoading, isAdmin, isVicerrector, activeRole } = useAuth();
    if (isLoading) return <PageLoader />;
    if (!isAuthenticated) return <Navigate to="/login" replace />;

    const effectiveRole = activeRole || (
        isAdmin ? 'dosier_admin' :
        isVicerrector ? 'dosier_vicerrector' : ''
    );

    const isVicerrectorMode = effectiveRole === 'dosier_vicerrector' || (isVicerrector && effectiveRole !== 'dosier_admin');

    // El Vicerrector no realiza documentos: redirigir a la bandeja oficial de supervisión
    if (isVicerrectorMode) {
        return <Navigate to="/documentacion" replace />;
    }

    return <>{children}</>;
};

const NavigateToProjectDetail = () => {
    const { projectUuid } = useParams();
    const { isAdmin, isCoordCarrera, isCoordAcad, isVicerrector } = useAuth();
    const isSupervisor = isAdmin || isCoordCarrera || isCoordAcad || isVicerrector;
    const prefix = isSupervisor ? '/documentacion' : '/documentacion/mis-proyectos';
    return <Navigate to={`${prefix}/monitoreo/${projectUuid}`} replace />;
};

const NavigateToCurriculumProjects = () => {
    const { isAdmin, isCoordCarrera, isCoordAcad, isVicerrector } = useAuth();
    const isSupervisor = isAdmin || isCoordCarrera || isCoordAcad || isVicerrector;
    const target = isSupervisor ? '/documentacion' : '/documentacion/mis-proyectos';
    return <Navigate to={target} replace />;
};

const FeedbackRouteDispatcher = () => {
    const { isAdmin } = useAuth();
    if (isAdmin) {
        return <AdminFeedbackPage />;
    }
    return <UserFeedbackPage />;
};

// ─── App ──────────────────────────────────────────────────────────────────────
function App() {
    const [theme, setTheme] = useState<'dark' | 'light'>(() => {
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'dark' || savedTheme === 'light') return savedTheme;
        
        if (typeof window !== 'undefined' && window.matchMedia) {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return 'light';
    });

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
    }, [theme]);

    const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

    return (
        <AuthProvider>
            <BrowserRouter basename={import.meta.env.BASE_URL}>
                <ConfirmProvider>
                    <NotificationsProvider>
                    <Suspense fallback={<PageLoader />}>
                    <Routes>
                        {/* Public Landing Page */}
                        <Route path="/" element={
                            <AuthenticatedRedirect>
                                <Landing currentTheme={theme} toggleTheme={toggleTheme} />
                            </AuthenticatedRedirect>
                        } />
                        <Route path="/login" element={
                            <AuthenticatedRedirect>
                                <Login currentTheme={theme} toggleTheme={toggleTheme} />
                            </AuthenticatedRedirect>
                        } />
                        <Route path="/auth/microsoft-callback" element={
                            <MicrosoftCallback />
                        } />
                        <Route path="/auth/recuperar-contrasenia" element={
                            <RecuperarContrasenia currentTheme={theme} toggleTheme={toggleTheme} />
                        } />
                        <Route path="/auth/ver-contrasenia" element={
                            <VerContrasenia currentTheme={theme} toggleTheme={toggleTheme} />
                        } />
                        <Route path="/auth/reestablecer-alerta" element={
                            <ResetAlertPage />
                        } />

                        {/* Internal Pages with Layout (Stable) */}
                        <Route element={
                            <ProtectedRoute>
                                <DashboardLayout theme={theme} toggleTheme={toggleTheme}>
                                    <Outlet />
                                </DashboardLayout>
                            </ProtectedRoute>
                        }>
                            <Route path="/dashboard" element={<Dashboard />} />
                            <Route path="/calendario" element={<CalendarioPage />} />
                            <Route path="/configuracion" element={<SettingsPage />} />
                            <Route path="/settings" element={<RedirectPreserveSearch to="/configuracion" />} />
                            <Route path="/derechos-arco" element={<Navigate to="/dashboard" replace />} />
                            <Route path="/lopdp" element={<AdminRoute><LopdpAdminPage /></AdminRoute>} />
                            <Route path="/analiticas" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector']}><AnalyticsPage /></RoleRoute>} />
                            <Route path="/notificaciones" element={<NotificationsPage />} />
                            <Route path="/usuarios" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_acad', 'dosier_vicerrector']}><UsersPage /></RoleRoute>} />
                            <Route path="/auditoria" element={<AdminRoute><AuditPage /></AdminRoute>} />
                            <Route path="/parametros-normativos" element={<Navigate to="/configuracion?tab=parametros" replace />} />
                             <Route path="/emails" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_acad', 'dosier_vicerrector', 'dosier_coord_carrera']}><EmailEnginePage /></RoleRoute>} />
                             <Route path="/admin/documentos" element={<AdminRoute><DocumentMaintenancePage /></AdminRoute>} />
                             <Route path="/plantillas" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector']}><DocumentTemplatesPage /></RoleRoute>} />
                             <Route path="/formatos" element={<RedirectPreserveSearch to="/plantillas" />} />
                             <Route path="/formatos-oficiales" element={<RedirectPreserveSearch to="/plantillas" />} />
                             <Route path="/admin/plantillas" element={<RedirectPreserveSearch to="/plantillas" />} />
                             <Route path="/templates" element={<RedirectPreserveSearch to="/plantillas" />} />
                             <Route path="/solicitudes" element={<SolicitudesPage />} />
                             <Route path="/solicitud" element={<RedirectPreserveSearch to="/solicitudes" />} />
                             <Route path="/incidencias" element={<FeedbackRouteDispatcher />} />
                             <Route path="/feedback" element={<RedirectPreserveSearch to="/incidencias" />} />
                             <Route path="/sugerencias" element={<RedirectPreserveSearch to="/incidencias" />} />
                             <Route path="/admin/incidencias" element={<AdminRoute><AdminFeedbackPage /></AdminRoute>} />
                             <Route path="/mis-incidencias" element={<UserFeedbackPage />} />
                             <Route path="/admin" element={<Navigate to="/usuarios" replace />} />
                             <Route path="/admin/audit" element={<Navigate to="/auditoria" replace />} />
                             <Route path="/admin/configuracion" element={<RedirectPreserveSearch to="/parametros-normativos" />} />
                             <Route path="/admin/lopdp" element={<Navigate to="/lopdp" replace />} />
                             <Route path="/admin/emails" element={<Navigate to="/emails" replace />} />
                             <Route path="/proyectos/:projectUuid" element={<NavigateToProjectDetail />} />
                            <Route path="/documentacion/proyectos" element={<NavigateToCurriculumProjects />} />
                            <Route path="/lopdp/arco" element={<Navigate to="/dashboard" replace />} />
                            <Route path="/lopdp/admin" element={<Navigate to="/lopdp" replace />} />
                            
                            {/* Salas Curriculares Colegiadas (Exclusivo Docentes con sus Coordinadores de Carrera) */}
                            <Route path="/salas-curriculares" element={<RoleRoute allowedRoles={['dosier_docente', 'dosier_coord_carrera', 'dosier_admin']}><SalaCarreraPage /></RoleRoute>} />
                            <Route path="/salas-curriculares/:idCarrera" element={<RoleRoute allowedRoles={['dosier_docente', 'dosier_coord_carrera', 'dosier_admin']}><SalaCarreraPage /></RoleRoute>} />
                            <Route path="/documentacion/carrera/:idCarrera/sala-curricular" element={<RoleRoute allowedRoles={['dosier_docente', 'dosier_coord_carrera', 'dosier_admin']}><SalaCarreraPage /></RoleRoute>} />

                            {/* Gestión Curricular de Carrera (Perfil de Egreso, RDAs, Matriz de Tributación y Resolución CES) */}
                            <Route path="/gestion-carrera" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector']}><GestionCarreraPage /></RoleRoute>} />
                            
                            {/* Supervision Context (Admin, Coordinadores, Vicerrector) */}
                            <Route path="/documentacion" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector']}><SupervisionCurricularPage /></RoleRoute>} />
                            <Route path="/documentacion/workspace/:templateCode/:projectUuid" element={<ProtectedRoute><DocumentWorkspace /></ProtectedRoute>} />
                            <Route path="/documentacion/expediente/:idExpediente" element={<ProtectedRoute><ExpedienteAsignaturaPage /></ProtectedRoute>} />
                            <Route path="/documentacion/monitoreo/:projectUuid" element={<RoleRoute allowedRoles={['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector']}><MonitoreoCurricularPage /></RoleRoute>} />
                            <Route path="/documentacion/revision/:instanceUuid" element={<RevisionCurricularPage />} />
                            <Route path="/documentacion/revision-tecnica/:projectUuid" element={<RevisionCurricularPage />} />
                            
                            {/* Author / Docente Context */}
                            <Route path="/documentacion/mis-proyectos" element={<AuthorRoute><MisAsignaturasPage /></AuthorRoute>} />
                            <Route path="/documentacion/mis-proyectos/workspace/:templateCode/:projectUuid" element={<AuthorRoute><DocumentWorkspace /></AuthorRoute>} />
                            <Route path="/documentacion/mis-proyectos/monitoreo/:projectUuid" element={<AuthorRoute><MonitoreoCurricularPage /></AuthorRoute>} />
                            
                            <Route path="/verificacion" element={<VerifyDocument />} />
                            <Route path="/verificar-firma" element={<RedirectPreserveSearch to="/verificacion" />} />
                            <Route path="/verify" element={<RedirectPreserveSearch to="/verificacion" />} />
                        </Route>

                        {/* Public Verification Page (Accessible without authentication) */}
                        <Route path="/verificacion/:code" element={<VerifyDocument />} />
                        <Route path="/verificar-firma/:code" element={<RedirectVerifyCode />} />
                        <Route path="/verify/:code" element={<RedirectVerifyCode />} />

                        <Route path="/consentimiento-lopdp" element={
                            <ProtectedRoute>
                                <LopdpConsentPage />
                            </ProtectedRoute>
                        } />

                        {/* Fallback */}
                        <Route path="*" element={<Navigate to="/dashboard" replace />} />
                    </Routes>
                    </Suspense>
                </NotificationsProvider>
               </ConfirmProvider>
            </BrowserRouter>
        </AuthProvider>
    );
}

export default App;
