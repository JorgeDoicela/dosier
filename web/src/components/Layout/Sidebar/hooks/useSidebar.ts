import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, ClipboardList, BarChart3, ShieldCheck, Users, Activity, Mail, Bell, Calendar, FileCode2, BookOpen, MessageSquarePlus, LifeBuoy, FileText, Layers } from 'lucide-react';
import { useAuth } from '../../../../api/AuthContext';
import { useNotifications } from '../../../../api/NotificationsContext';
import { curriculumProjectService } from '../../../../services/curriculumProjectService';
import { documentPortfolioService, type SupervisionExpediente } from '../../../../services/documentPortfolioService';
import { isPeaBorrador, isPeaEnRevision, isPeaPendienteParaRol } from '../../../../pages/Curriculum/utils/peaStatusWorkflow';
import type { MenuItem, SidebarProject, NotificationItem } from '../types';

const NOTIF_PANEL_WIDTH = 380;
const SIDEBAR_WIDTH = 248;
const SIDEBAR_REOPEN_WIDTH = 212;
const SIDEBAR_WIDTH_MAX = 368;
const SIDEBAR_AUTO_COLLAPSE_AT = 140;
const SIDEBAR_OPEN_MIN = 160;
const COLLAPSE_VISIBLE_RATIO = 0.72;
const COLLAPSE_INSTANT_RATIO = 0.9;
const DRAG_CLICK_THRESHOLD = 4;
const SIDEBAR_TRANSITION_MS = 280;
const SIDEBAR_COLLAPSE_MS = 420;

interface UseSidebarProps {
    isCollapsed: boolean;
    onCollapse: () => void;
    onExpand: () => void;
}

export const useSidebar = ({ isCollapsed, onCollapse, onExpand }: UseSidebarProps) => {
    const { logout, hasPermission, roles, availableRoles, activeRole, setActiveRole, isAdmin, isDocente, isCoordCarrera, isCoordAcad, isVicerrector, user, roleDisplayName } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const isMac = typeof window !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
    const searchShortcut = isMac ? '⌥K' : 'Alt+K';

    const [expandedWidth, setExpandedWidth] = useState(() => {
        const saved = localStorage.getItem('sidebar_width');
        const parsed = saved ? parseInt(saved, 10) : SIDEBAR_WIDTH;
        if (!Number.isFinite(parsed)) return SIDEBAR_WIDTH;
        if (parsed < SIDEBAR_WIDTH) return SIDEBAR_REOPEN_WIDTH;
        return Math.min(SIDEBAR_WIDTH_MAX, parsed);
    });

    const prevCollapsedRef = useRef(isCollapsed);
    const skipNextExpandEffectRef = useRef(false);
    const [isDragging, setIsDragging] = useState(false);
    const [isClosingAnim, setIsClosingAnim] = useState(false);
    const [peekWidth, setPeekWidth] = useState<number | null>(null);
    const peekWidthRef = useRef<number | null>(null);

    const setPeek = (w: number | null) => {
        peekWidthRef.current = w;
        setPeekWidth(w);
    };

    const desktopWidth = peekWidth ?? (isCollapsed ? 0 : expandedWidth);
    const contentWidth = peekWidth ?? (isCollapsed ? SIDEBAR_WIDTH : expandedWidth);
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
    const sidebarReveal = isDesktop
        ? Math.min(1, Math.max(0, desktopWidth / expandedWidth))
        : 1;
    const isSidebarClosing = isDesktop && sidebarReveal < 1;

    const bellRef = useRef<HTMLButtonElement>(null);
    const [notifPanelPos, setNotifPanelPos] = useState({ bottom: 0, left: 0, width: NOTIF_PANEL_WIDTH });
    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
    const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

    const updateNotifPanelPos = useCallback(() => {
        if (!bellRef.current) return;
        const rect = bellRef.current.getBoundingClientRect();
        const panelWidth = Math.min(NOTIF_PANEL_WIDTH, window.innerWidth - 24);
        const bellCenterX = rect.left + rect.width / 2;
        const left = Math.min(
            Math.max(bellCenterX - panelWidth / 2, 16),
            window.innerWidth - panelWidth - 16
        );
        setNotifPanelPos({
            bottom: window.innerHeight - rect.top + 10,
            left,
            width: panelWidth
        });
    }, []);

    useEffect(() => {
        if (!isNotificationsOpen) return;
        updateNotifPanelPos();
        window.addEventListener('resize', updateNotifPanelPos);
        window.addEventListener('scroll', updateNotifPanelPos, true);
        return () => {
            window.removeEventListener('resize', updateNotifPanelPos);
            window.removeEventListener('scroll', updateNotifPanelPos, true);
        };
    }, [isNotificationsOpen, updateNotifPanelPos]);

    const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(
        location.pathname.startsWith('/analiticas')
    );
    const [isUsersOpen, setIsUsersOpen] = useState(
        location.pathname.startsWith('/usuarios')
    );
    const [isParametrosOpen, setIsParametrosOpen] = useState(
        location.pathname.startsWith('/parametros-normativos')
    );
    const [isInvestigacionOpen, setIsInvestigacionOpen] = useState(
        location.pathname === '/documentacion' || (location.pathname.startsWith('/documentacion/') && !location.pathname.startsWith('/documentacion/mis-proyectos'))
    );
    const [isMisProyectosOpen, setIsMisProyectosOpen] = useState(
        location.pathname.startsWith('/documentacion/mis-proyectos')
    );
    const [isSolicitudesOpen, setIsSolicitudesOpen] = useState(
        location.pathname.startsWith('/solicitudes') ||
        location.pathname.startsWith('/incidencias') ||
        location.pathname.startsWith('/mis-incidencias') ||
        location.pathname.startsWith('/admin/incidencias')
    );
    const [sidebarProjects, setSidebarProjects] = useState<SidebarProject[]>([]);
    const [sidebarMyProjects, setSidebarMyProjects] = useState<SidebarProject[]>([]);
    const [sidebarProjectsLoading, setSidebarProjectsLoading] = useState(false);
    const [showAllProjects, setShowAllProjects] = useState(false);

    const isFirstRender = useRef(true);

    const effectiveRole = activeRole || (
        isAdmin ? 'dosier_admin' :
        isVicerrector ? 'dosier_vicerrector' :
        isCoordAcad ? 'dosier_coord_acad' :
        isCoordCarrera ? 'dosier_coord_carrera' :
        isDocente ? 'dosier_docente' : ''
    );

    const isVicerrectorMode = effectiveRole === 'dosier_vicerrector' || (isVicerrector && effectiveRole !== 'dosier_admin');

    const fetchSidebarProjects = useCallback(async () => {
        if (!user) return;
        try {
            setSidebarProjectsLoading(true);
            const esSupervisora = isAdmin || isVicerrector || isCoordAcad || isCoordCarrera;

            const sortProjects = (list: any[]) => {
                return [...list].sort((a: any, b: any) => {
                    const dateA = a.fecha_modificacion || a.fecha_registro || '';
                    const dateB = b.fecha_modificacion || b.fecha_registro || '';
                    if (dateA && dateB) {
                        const diff = new Date(dateB).getTime() - new Date(dateA).getTime();
                        if (!isNaN(diff) && diff !== 0) return diff;
                    }
                    const titleA = (a.titulo || a.title || '').trim();
                    const titleB = (b.titulo || b.title || '').trim();
                    return titleA.localeCompare(titleB);
                });
            };

            const sidebarRoleContext = (
                effectiveRole === 'dosier_admin' ? 'dosier_admin' :
                effectiveRole === 'dosier_vicerrector' ? 'dosier_vicerrector' :
                effectiveRole === 'dosier_coord_acad' ? 'dosier_coord_acad' :
                effectiveRole === 'dosier_coord_carrera' ? 'dosier_coord_carrera' :
                'dosier_admin'
            ) as 'dosier_admin' | 'dosier_vicerrector' | 'dosier_coord_acad' | 'dosier_coord_carrera';

            const mapExpedientesToSidebar = (exps: SupervisionExpediente[]): SidebarProject[] => {
                return exps
                    .map((exp) => {
                        const pendientesRol = (exp.documentos || []).filter((d) =>
                            isPeaPendienteParaRol(d.workflow_state, sidebarRoleContext)
                        ).length;
                        return { exp, pendientesRol };
                    })
                    .filter(({ pendientesRol }) => pendientesRol > 0)
                    .map(({ exp, pendientesRol }) => ({
                        uuid: exp.uuid_expediente,
                        id_expediente: exp.id_expediente,
                        titulo: pendientesRol > 1
                            ? `${exp.nombre_asignatura || 'Asignatura'} (${pendientesRol})`
                            : (exp.nombre_asignatura || 'Asignatura'),
                        estado: 'EnRevision',
                        fecha_modificacion: exp.ultima_actualizacion,
                    }));
            };

            if (isVicerrectorMode) {
                const exps = await documentPortfolioService.getSupervisionExpedientes().catch(() => []);
                const mapped = mapExpedientesToSidebar(exps);
                setSidebarProjects(sortProjects(mapped));
                setSidebarMyProjects([]);
            } else if (esSupervisora) {
                const [expsRes, myRes] = await Promise.allSettled([
                    documentPortfolioService.getSupervisionExpedientes(),
                    curriculumProjectService.getMyProjects()
                ]);

                const exps = expsRes.status === 'fulfilled' ? expsRes.value : [];
                const myData = myRes.status === 'fulfilled' ? myRes.value : [];

                setSidebarProjects(sortProjects(mapExpedientesToSidebar(exps)));

                const myList = Array.isArray(myData) ? myData : (myData as any)?.items || [];
                setSidebarMyProjects(sortProjects(myList));
            } else {
                const data = await curriculumProjectService.getMyProjects();
                const projectList = Array.isArray(data) ? data : (data as any)?.items || [];
                const sorted = sortProjects(projectList);
                setSidebarProjects(sorted);
                setSidebarMyProjects(sorted);
            }
        } catch (err) {
            console.error('[DOSIER Sidebar] Error al cargar proyectos para el menú:', err);
        } finally {
            setSidebarProjectsLoading(false);
        }
    }, [user, isAdmin, isVicerrector, isCoordAcad, isCoordCarrera, isVicerrectorMode]);

    useEffect(() => {
        if (!user) {
            setSidebarProjects([]);
            setSidebarMyProjects([]);
            return;
        }
        fetchSidebarProjects();
    }, [user, isAdmin, fetchSidebarProjects]);

    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false;
            return;
        }
        if (location.pathname === '/documentacion' || location.pathname === '/documentacion/mis-proyectos') {
            fetchSidebarProjects();
        }
    }, [location.pathname, fetchSidebarProjects]);

    useEffect(() => {
        const handleProjectsChanged = () => {
            fetchSidebarProjects();
        };
        window.addEventListener('dosier-projects-changed', handleProjectsChanged);
        return () => {
            window.removeEventListener('dosier-projects-changed', handleProjectsChanged);
        };
    }, [fetchSidebarProjects]);

    const collapseAllMenus = useCallback(() => {
        setIsAnalyticsOpen(false);
        setIsUsersOpen(false);
        setIsParametrosOpen(false);
        setIsInvestigacionOpen(false);
        setIsMisProyectosOpen(false);
        setIsSolicitudesOpen(false);
    }, []);

    useEffect(() => {
        if (location.pathname.startsWith('/analiticas')) {
            setIsAnalyticsOpen(true);
        }
        if (location.pathname.startsWith('/usuarios')) {
            setIsUsersOpen(true);
        }
        if (location.pathname.startsWith('/parametros-normativos')) {
            setIsParametrosOpen(true);
        }
        const isMyProjectWorkspace = location.pathname.includes('/workspace/') && (
            location.pathname.includes('/mis-proyectos/') ||
            sidebarMyProjects.some(p => location.pathname.toLowerCase().includes(p.uuid.toLowerCase()))
        );

        if (location.pathname.startsWith('/documentacion/mis-proyectos') || isMyProjectWorkspace) {
            setIsMisProyectosOpen(true);
        }
        if (
            location.pathname.startsWith('/solicitudes') ||
            location.pathname.startsWith('/incidencias') ||
            location.pathname.startsWith('/mis-incidencias') ||
            location.pathname.startsWith('/admin/incidencias')
        ) {
            setIsSolicitudesOpen(true);
        }
        
        const isDocumentacionRoute = !isMyProjectWorkspace && (
            (location.pathname.startsWith('/documentacion') && !location.pathname.startsWith('/documentacion/mis-proyectos')) ||
            (location.pathname.includes('/workspace/') && !location.pathname.includes('/mis-proyectos/'))
        );
        if (isDocumentacionRoute) {
            setIsInvestigacionOpen(true);
        }
    }, [location.pathname, sidebarMyProjects]);

    let notifications: NotificationItem[] = [];
    let unreadCount = 0;
    let markAsRead = async (_uuid: string) => {};
    let markAllAsRead = async () => {};
    let addToast: ReturnType<typeof useNotifications>['addToast'] = () => '';

    try {
        const notificationsData = useNotifications();
        notifications = notificationsData.notifications;
        unreadCount = notificationsData.unreadCount;
        markAsRead = notificationsData.markAsRead;
        markAllAsRead = notificationsData.markAllAsRead;
        addToast = notificationsData.addToast;
    } catch (e) {
        // Fallback if context is not loaded
    }

    const handleNotificationClick = async (n: NotificationItem) => {
        if (!n.leido) {
            await markAsRead(n.uuid);
        }

        setIsNotificationsOpen(false);

        if (!n.url_accion) {
            addToast('Notificación consultada', 'El registro se ha marcado como leído en su historial.', 'info', undefined, undefined, undefined, true);
            return;
        }

        let targetPath = n.url_accion;
        let isExternal = false;

        if (targetPath.startsWith('http://') || targetPath.startsWith('https://')) {
            try {
                const urlObj = new URL(targetPath);
                if (urlObj.host === window.location.host) {
                    targetPath = urlObj.pathname + urlObj.search + urlObj.hash;
                } else {
                    isExternal = true;
                }
            } catch {
                isExternal = true;
            }
        }

        if (isExternal) {
            window.open(targetPath, '_blank');
            return;
        }

        const currentFullPath = location.pathname + location.search + location.hash;
        if (currentFullPath === targetPath) {
            window.dispatchEvent(new CustomEvent('dosier-projects-changed'));
            addToast('Estado sincronizado', 'Ya se encuentra en la vista correspondiente. Información actualizada al estado más reciente.', 'info', undefined, undefined, undefined, true);
        } else {
            navigate(targetPath);
            addToast('Navegando al proyecto', 'Consultando el estado actual del proyecto en curso.', 'info', undefined, undefined, undefined, true);
        }
    };

    const canEditTemplates = isAdmin || isCoordAcad || isVicerrector;

    const allMenuItems: MenuItem[] = [
        // ── Orientación y contexto personal ────────────────────────────────
        { name: 'Tablero', icon: Home, path: '/dashboard', roles: ['ANY'], group: 1 },
        { name: 'Notificaciones', icon: Bell, path: '/notificaciones', roles: ['dosier_admin'], group: 1 },
        { name: 'Calendario', icon: Calendar, path: '/calendario', roles: ['ANY'], group: 1 },
        { name: 'Salas Curriculares', icon: Users, path: '/salas-curriculares', roles: ['dosier_docente', 'dosier_coord_carrera', 'dosier_admin'], group: 1 },
        { name: 'Gestión de Carrera', icon: Layers, path: '/gestion-carrera', roles: ['dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector', 'dosier_admin'], group: 1 },
        // ── Ciclo documental y gestión curricular (inicio → formulación → revisión → aprobación) ──
        { name: 'Revisión Curricular', icon: ClipboardList, path: '/documentacion', roles: ['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector'], group: 1, hasChevron: true },
        { name: 'Portafolio Docente', icon: BookOpen, path: '/documentacion/mis-proyectos', roles: ['dosier_docente', 'dosier_admin'], group: 1, hasChevron: true },
        ...(!canEditTemplates ? [
            { name: 'Formatos', icon: FileText, path: '/plantillas', roles: ['dosier_coord_carrera'], group: 1 }
        ] : []),
        // ── Resultados, evidencias y observabilidad ─────────────────────────
        { name: 'Verificación', icon: ShieldCheck, path: '/verificacion', roles: ['ANY'], group: 2 },
        { name: 'Asistencia', icon: LifeBuoy, path: '/solicitudes', roles: ['ANY'], group: 2, hasChevron: true },
        { name: 'Analíticas', icon: BarChart3, path: '/analiticas', roles: ['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector'], group: 2 },
        // ── Administración y Control Total del Sistema ──────────────────────
        { name: 'Usuarios', icon: Users, path: '/usuarios', roles: ['dosier_admin', 'dosier_coord_acad', 'dosier_vicerrector'], group: 3, hasChevron: true },
        ...(canEditTemplates ? [
            { name: 'Plantillas', icon: FileCode2, path: '/plantillas', roles: ['dosier_admin', 'dosier_coord_acad', 'dosier_vicerrector'], group: 3 }
        ] : []),
        { name: 'Correos', icon: Mail, path: '/emails', roles: ['dosier_admin', 'dosier_coord_acad', 'dosier_vicerrector', 'dosier_coord_carrera'], group: 3 },
        { name: 'Auditoría', icon: Activity, path: '/auditoria', roles: ['dosier_admin'], group: 3 },
    ];

    const menuItems = allMenuItems.filter(item => {
        if (item.path === '/notificaciones' && effectiveRole !== 'dosier_admin') return false;

        // Regla institucional innegociable: El Vicerrector no realiza documentos ni participa en salas colegiadas
        if (isVicerrectorMode) {
            if (item.path === '/salas-curriculares' || item.path === '/documentacion/mis-proyectos') {
                return false;
            }
        }

        // Si el rol activo es Administrador puro, ve todos los módulos autorizados
        if (effectiveRole === 'dosier_admin' && isAdmin) return true;

        if (item.permission) {
            const [module, op] = item.permission.split(':');
            return hasPermission(module, op);
        }

        if (item.roles) {
            if (item.roles.includes('ANY')) return true;
            if (item.roles.includes(effectiveRole)) return true;

            // Para otros roles institucionales con asignación dual en SIGAFI (ej. Coordinador que también es Docente)
            if (!isVicerrectorMode) {
                const checkRoles = item.roles.map(r => r.toLowerCase());
                if (checkRoles.includes('dosier_docente') && isDocente) return true;
                if (checkRoles.includes('dosier_coord_carrera') && isCoordCarrera) return true;
                if (checkRoles.includes('dosier_coord_acad') && isCoordAcad) return true;
                return item.roles.some(r => roles.includes(r.toLowerCase()));
            }
            return false;
        }

        return true;
    });

    const activeItem = menuItems.reduce<MenuItem | null>((best, item) => {
        let isMatch = location.pathname === item.path
            || (item.path !== '/dashboard' && location.pathname.startsWith(item.path));

        if (!isMatch && item.path === '/solicitudes') {
            isMatch = location.pathname.startsWith('/incidencias') ||
                      location.pathname.startsWith('/mis-incidencias') ||
                      location.pathname.startsWith('/admin/incidencias');
        }

        if (!isMatch && item.name === 'Portafolio Docente') {
            isMatch = location.pathname.includes('/workspace/') && (
                location.pathname.includes('/mis-proyectos/') ||
                sidebarMyProjects.some(p => location.pathname.toLowerCase().includes(p.uuid.toLowerCase()))
            );
        }

        if (isMatch && (!best || item.path.length > best.path.length)) {
            return item;
        }
        return best;
    }, null);

    const group1 = menuItems.filter(item => item.group === 1);
    const group2 = menuItems.filter(item => item.group === 2);
    const group3 = menuItems.filter(item => item.group === 3);

    const resolveExpandTarget = () => SIDEBAR_REOPEN_WIDTH;

    const persistExpandedWidth = (width: number) => {
        const clamped = Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_OPEN_MIN, Math.round(width)));
        setExpandedWidth(clamped);
        localStorage.setItem('sidebar_width', String(clamped));
        return clamped;
    };

    const animatePeekWidth = (target: number, onDone?: () => void) => {
        const from = peekWidthRef.current ?? (isCollapsed ? 0 : expandedWidth);
        const isClosing = target === 0;
        const duration = isClosing ? SIDEBAR_COLLAPSE_MS : SIDEBAR_TRANSITION_MS;

        if (isClosing) {
            setIsClosingAnim(true);
        }

        setPeek(from);

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                setPeek(target);
                window.setTimeout(() => {
                    onDone?.();
                    setPeek(null);
                    if (isClosing) {
                        setIsClosingAnim(false);
                    }
                }, duration);
            });
        });
    };

    const collapseWithAnimation = () => {
        if (isCollapsed || isClosingAnim) return;
        animatePeekWidth(0, onCollapse);
    };

    useEffect(() => {
        const wasCollapsed = prevCollapsedRef.current;
        prevCollapsedRef.current = isCollapsed;

        if (!wasCollapsed || isCollapsed) return;

        const target = resolveExpandTarget();
        if (target !== expandedWidth) {
            setExpandedWidth(target);
            localStorage.setItem('sidebar_width', String(target));
        }

        if (skipNextExpandEffectRef.current) {
            skipNextExpandEffectRef.current = false;
            return;
        }

        if (peekWidthRef.current === null) {
            animatePeekWidth(target);
        }
    }, [isCollapsed]);

    const cleanupDragListeners = (
        doDrag: (e: MouseEvent) => void,
        stopDrag: () => void
    ) => {
        document.body.style.removeProperty('user-select');
        document.body.style.removeProperty('cursor');
        document.removeEventListener('mousemove', doDrag);
        document.removeEventListener('mouseup', stopDrag);
    };

    const startResizing = (mouseDownEvent: React.MouseEvent) => {
        mouseDownEvent.preventDefault();
        setIsDragging(true);
        const startWidth = peekWidthRef.current ?? expandedWidth;
        setPeek(startWidth);
        const startX = mouseDownEvent.clientX;
        let maxDelta = 0;

        const stopDrag = () => {
            setIsDragging(false);
            cleanupDragListeners(doDrag, stopDrag);

            const currentWidth = peekWidthRef.current ?? expandedWidth;
            const clicked = maxDelta <= DRAG_CLICK_THRESHOLD;
            const releasedInCollapseZone = maxDelta > DRAG_CLICK_THRESHOLD
                && currentWidth < SIDEBAR_AUTO_COLLAPSE_AT;
            const shouldCollapse = clicked || releasedInCollapseZone;

            if (shouldCollapse) {
                collapseWithAnimation();
            } else {
                const finalWidth = persistExpandedWidth(currentWidth);
                if (Math.abs(finalWidth - currentWidth) > 2) {
                    animatePeekWidth(finalWidth);
                } else {
                    setPeek(null);
                }
            }
        };

        const doDrag = (mouseMoveEvent: MouseEvent) => {
            const delta = mouseMoveEvent.clientX - startX;
            maxDelta = Math.max(maxDelta, Math.abs(delta));
            const nextWidth = startWidth + delta;
            setPeek(Math.min(SIDEBAR_WIDTH_MAX, Math.max(0, nextWidth)));
        };

        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'col-resize';
        document.addEventListener('mousemove', doDrag);
        document.addEventListener('mouseup', stopDrag);
    };

    const startExpandDrag = (mouseDownEvent: React.MouseEvent) => {
        mouseDownEvent.preventDefault();
        setIsDragging(true);
        setPeek(0);
        const startX = mouseDownEvent.clientX;
        const expandTarget = resolveExpandTarget();
        let lastReveal = 0;

        const stopDrag = () => {
            setIsDragging(false);
            cleanupDragListeners(doDrag, stopDrag);

            const currentWidth = peekWidthRef.current ?? 0;
            const clicked = lastReveal <= DRAG_CLICK_THRESHOLD;
            const shouldExpand = clicked || currentWidth >= expandTarget * COLLAPSE_VISIBLE_RATIO;

            if (shouldExpand) {
                if (expandTarget !== expandedWidth) {
                    setExpandedWidth(expandTarget);
                    localStorage.setItem('sidebar_width', String(expandTarget));
                }
                skipNextExpandEffectRef.current = true;
                animatePeekWidth(expandTarget, onExpand);
            } else {
                animatePeekWidth(0);
            }
        };

        const doDrag = (mouseMoveEvent: MouseEvent) => {
            const reveal = Math.max(0, mouseMoveEvent.clientX - startX);
            lastReveal = reveal;

            if (reveal >= expandTarget * COLLAPSE_INSTANT_RATIO) {
                setIsDragging(false);
                document.body.style.removeProperty('user-select');
                document.body.style.removeProperty('cursor');
                document.removeEventListener('mousemove', doDrag);
                document.removeEventListener('mouseup', stopDrag);
                if (expandTarget !== expandedWidth) {
                    setExpandedWidth(expandTarget);
                    localStorage.setItem('sidebar_width', String(expandTarget));
                }
                skipNextExpandEffectRef.current = true;
                onExpand();
                setPeek(null);
                return;
            }

            setPeek(Math.min(expandTarget, reveal));
        };

        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'col-resize';
        document.addEventListener('mousemove', doDrag);
        document.addEventListener('mouseup', stopDrag);
    };

    const triggerCommandPalette = () => {
        const event = new KeyboardEvent('keydown', {
            key: 'k',
            altKey: true,
            bubbles: true
        });
        window.dispatchEvent(event);
    };

    const userInitials = user?.nombre_completo
        ?.split(' ')
        .map((n: string) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'US';

    const username = user?.usuario?.split('@')[0] || user?.nombre_completo || 'Usuario';

    return {
        logout,
        isAdmin,
        user,
        roleDisplayName,
        availableRoles,
        activeRole,
        setActiveRole,
        navigate,
        location,
        searchShortcut,
        isDragging,
        isClosingAnim,
        peekWidth,
        desktopWidth,
        contentWidth,
        isDesktop,
        sidebarReveal,
        isSidebarClosing,
        bellRef,
        notifPanelPos,
        isUserMenuOpen,
        setIsUserMenuOpen,
        isNotificationsOpen,
        setIsNotificationsOpen,
        isAnalyticsOpen,
        setIsAnalyticsOpen,
        isUsersOpen,
        setIsUsersOpen,
        isParametrosOpen,
        setIsParametrosOpen,
        isInvestigacionOpen,
        setIsInvestigacionOpen,
        isMisProyectosOpen,
        setIsMisProyectosOpen,
        isSolicitudesOpen,
        setIsSolicitudesOpen,
        sidebarProjects,
        sidebarMyProjects,
        sidebarProjectsLoading,
        showAllProjects,
        setShowAllProjects,
        notifications,
        unreadCount,
        markAllAsRead,
        handleNotificationClick,
        activeItem,
        group1,
        group2,
        group3,
        startResizing,
        startExpandDrag,
        triggerCommandPalette,
        userInitials,
        username,
        updateNotifPanelPos,
        expandedWidth,
        collapseAllMenus
    };
};
