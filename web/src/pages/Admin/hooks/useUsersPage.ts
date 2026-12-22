import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usersService, type ManagedUserDto, type RoleDto } from '../../../services/usersService';
import type { UsersTabMode, FiltroElegibleMode } from '../components/UsersPage/UsersHeader';

export type ManagedUser = ManagedUserDto;
export type Role = RoleDto;

export interface PendingUserDraft {
    type: 'edit';
    uuid: string;
    userName: string;
    timestamp: number;
}

export interface ConfirmDialog {
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void | Promise<void>;
    type: 'danger' | 'warning' | 'info' | 'success';
}

export const useUsersPage = () => {
    const [users, setUsers] = useState<ManagedUser[]>([]);
    const [roles, setRoles] = useState<Role[]>([]);
    const [search, setSearch] = useState('');
    const [searchParams, setSearchParams] = useSearchParams();
    const searchInputRef = useRef<HTMLInputElement>(null);
    const lastOpenedUuidRef = useRef<string | null>(null);
    const openedAtRef = useRef<number>(0);
    const isOverlayMouseDownRef = useRef(false);
    const typeParam = searchParams.get('type')?.toUpperCase();
    const activeTab: UsersTabMode = 
        typeParam === 'CARRERAS' ? 'CARRERAS' :
        typeParam === 'GRUPOS' ? 'GRUPOS' :
        typeParam === 'ADMINISTRATIVO' ? 'ADMINISTRATIVOS' : 'DOCENTES';
    const userType: 'DOCENTE' | 'ADMINISTRATIVO' = 
        (typeParam === 'ADMINISTRATIVO') ? 'ADMINISTRATIVO' : 'DOCENTE';
    const openUuid = searchParams.get('open');

    // Subfiltros de segmentación
    const [filtroDocente, setFiltroDocente] = useState<'CON_DOCENCIA' | 'TODOS'>('CON_DOCENCIA');
    const [filtroElegible, setFiltroElegible] = useState<FiltroElegibleMode>('TODOS');
    const soloConHoras = filtroDocente === 'CON_DOCENCIA';
    const setSoloConHoras = (val: boolean) => setFiltroDocente(val ? 'CON_DOCENCIA' : 'TODOS');
    const [estadoEstudiante, setEstadoEstudiante] = useState<'ACTIVO' | 'GRADUADO' | 'TODOS'>('ACTIVO');
    const [origenEstudiante, setOrigenEstudiante] = useState<'INSTITUTO' | 'CONDUCCION' | 'TODOS'>('INSTITUTO');
    const [departamento, setDepartamento] = useState('');

    const setActiveTab = (tab: UsersTabMode) => {
        setSearch('');
        setDetailUser(null);
        setPage(1);
        lastOpenedUuidRef.current = null;
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            if (tab === 'CARRERAS') {
                next.set('type', 'CARRERAS');
            } else if (tab === 'GRUPOS') {
                next.set('type', 'GRUPOS');
            } else if (tab === 'ADMINISTRATIVOS') {
                next.set('type', 'ADMINISTRATIVO');
            } else {
                next.set('type', 'DOCENTE');
            }
            next.delete('open');
            return next;
        });
    };

    const setUserType = (type: 'DOCENTE' | 'ADMINISTRATIVO') => {
        setActiveTab(type === 'ADMINISTRATIVO' ? 'ADMINISTRATIVOS' : 'DOCENTES');
    };

    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [pageSize] = useState(10);

    const [loading, setLoading] = useState(false);
    const [updating, setUpdating] = useState<string | null>(null);
    const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
    const [detailUser, setDetailUser] = useState<ManagedUser | null>(null);
    const [lastActiveUserId, setLastActiveUserId] = useState<string | null>(null);
    const [error, setError] = useState('');

    // Researcher/docente profile metadata draft states
    const [pendingUserDraft, setPendingUserDraft] = useState<PendingUserDraft | null>(null);

    const [confirmDialog, setConfirmDialog] = useState<ConfirmDialog>({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: () => { },
        type: 'warning'
    });

    const fetchUsers = async () => {
        if (activeTab === 'CARRERAS' || activeTab === 'GRUPOS') return;
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams({
                search,
                type: userType,
                page: String(page),
                pageSize: String(pageSize),
                soloConHoras: String(filtroDocente === 'CON_DOCENCIA'),
                estadoEstudiante,
                origenEstudiante,
                departamento
            });
            if (filtroElegible === 'ELEGIBLES') params.set('soloElegibles', 'true');
            else if (filtroElegible === 'NO_ELEGIBLES') params.set('soloElegibles', 'false');
            const data = await usersService.getUsers(params);
            const items: ManagedUser[] = data.items || [];
            setUsers(items);
            setTotalCount(data.total_count ?? 0);
            setTotalPages(data.total_pages ?? 0);
        } catch (err: any) {
            console.error('Error fetching users:', err);
            setError(err?.response?.data?.message || 'Error al consultar la lista de personal y usuarios.');
            setUsers([]);
            setTotalCount(0);
            setTotalPages(0);
        } finally {
            setLoading(false);
        }
    };

    // Disparo reactivo de búsqueda con debounce al modificar filtros
    useEffect(() => {
        if (activeTab === 'CARRERAS') return;
        const timer = setTimeout(() => {
            fetchUsers();
        }, search ? 280 : 0);

        return () => clearTimeout(timer);
    }, [search, userType, page, filtroDocente, filtroElegible, departamento, activeTab]);

    // Deep-link from CommandPalette
    useEffect(() => {
        if (!openUuid) {
            lastOpenedUuidRef.current = null;
            return;
        }
        if (openUuid === lastOpenedUuidRef.current) return;
        lastOpenedUuidRef.current = openUuid; // Synchronous ref assignment to prevent race-conditions on fast re-renders
        let cancelled = false;

        const resolveOpenUser = async () => {
            try {
                const data = await usersService.getUsers(
                    `search=${encodeURIComponent(openUuid)}&type=${userType}&page=1&pageSize=5`
                );
                if (cancelled) return;

                const items: ManagedUser[] = data.items ?? [];
                const searchLower = openUuid.trim().toLowerCase();
                const target = items.find(
                    u => 
                        (u.id_profesor && u.id_profesor.trim().toLowerCase() === searchLower) ||
                        (u.user_uuid && u.user_uuid.trim().toLowerCase() === searchLower)
                ) ?? items[0];

                if (target) {
                    setDetailUser(target);
                    setSearch(target.id_profesor || target.nombre_completo);
                    setPage(1);
                    openedAtRef.current = Date.now();
                    setLastActiveUserId(null);
                }
            } catch (err) {
                console.error('[resolveOpenUser] Error en petición API:', err);
            }
        };

        resolveOpenUser();
        return () => { 
            cancelled = true; 
            lastOpenedUuidRef.current = null; // Permite que re-montajes de React StrictMode vuelvan a ejecutar la petición
        };
    }, [openUuid, userType]);

    const handleCloseDetail = () => {
        if (Date.now() - openedAtRef.current < 300) {
            return;
        }
        if (detailUser) {
            setLastActiveUserId(detailUser.id_profesor);
        }
        setDetailUser(null);
        lastOpenedUuidRef.current = null;
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.delete('open');
            return next;
        }, { replace: true });
    };

    const [availableDepartments, setAvailableDepartments] = useState<string[]>([]);

    const fetchRoles = async () => {
        try {
            const data = await usersService.getRoles();
            setRoles(data);
        } catch (error) {
            console.error('Error fetching roles:', error);
        }
    };

    const fetchDepartments = async () => {
        try {
            const data = await usersService.getDepartments();
            setAvailableDepartments(data);
        } catch (error) {
            console.error('Error fetching departments:', error);
        }
    };

    useEffect(() => {
        fetchRoles();
        fetchDepartments();

        // Check researcher/docente draft
        const userMetaStr = localStorage.getItem('user_metadata_draft_metadata');
        if (userMetaStr) {
            try {
                setPendingUserDraft(JSON.parse(userMetaStr));
            } catch (e) {
                console.error("Error reading user draft metadata", e);
            }
        }
    }, []);

    // Researcher profile draft handlers
    const handleRestoreUserDraft = () => {
        if (!pendingUserDraft) return;
        const user = users.find(u => u.user_uuid === pendingUserDraft.uuid);
        if (user) {
            setSelectedUser(user);
        } else {
            // Partial user since UserProfileModal only needs uuid and name
            setSelectedUser({
                user_uuid: pendingUserDraft.uuid,
                nombre_completo: pendingUserDraft.userName,
                id_profesor: '',
                email: '',
                type: '',
                roles: [],
                role_codes: [],
                firma_habilitada: false
            } as any);
        }
    };

    const handleDiscardUserDraft = () => {
        setConfirmDialog({
            isOpen: true,
            title: 'Descartar Borrador de Perfil',
            message: '¿Está seguro de descartar el borrador guardado del perfil de usuario? Esta acción no se puede deshacer.',
            type: 'danger',
            onConfirm: () => {
                localStorage.removeItem('user_metadata_draft_metadata');
                if (pendingUserDraft?.uuid) {
                    localStorage.removeItem(`edit_user_metadata_draft_${pendingUserDraft.uuid}`);
                }
                setPendingUserDraft(null);
                setConfirmDialog(p => ({ ...p, isOpen: false }));
            }
        });
    };

    const toggleRole = async (userId: string, roleCode: string, hasRole: boolean) => {
        setUpdating(`${userId}-${roleCode}`);
        try {
            if (hasRole) {
                await usersService.revokeRole({ id_usuario: userId, role_code: roleCode, user_type: userType });
            } else {
                await usersService.assignRole({ id_usuario: userId, role_code: roleCode, user_type: userType });
            }
            await fetchUsers();
        } catch (error) {
            console.error('Error updating role:', error);
        } finally {
            setUpdating(null);
        }
    };

    const handleRoleToggle = (userId: string, userName: string, roleCode: string, roleName: string, hasRole: boolean) => {
        setConfirmDialog({
            isOpen: true,
            title: hasRole ? 'Revocar Rol' : 'Asignar Rol',
            message: hasRole
                ? `¿Está seguro de revocar el rol "${roleName}" al usuario "${userName}"?`
                : `¿Está seguro de asignar el rol "${roleName}" al usuario "${userName}"?`,
            type: hasRole ? 'danger' : 'success',
            onConfirm: async () => {
                await toggleRole(userId, roleCode, hasRole);
            }
        });
    };

    return {
        activeTab,
        setActiveTab,
        users,
        roles,
        search,
        setSearch,
        userType,
        setUserType,
        soloConHoras,
        setSoloConHoras,
        filtroDocente,
        setFiltroDocente,
        filtroElegible,
        setFiltroElegible,
        handleToggleElegible: async (u: ManagedUser) => {
            if (!u.id_usuario) return;
            const nextVal = !(u.elegible ?? true);
            try {
                await usersService.updateUserElegible(u.id_usuario, nextVal);
                if (filtroElegible !== 'TODOS') {
                    await fetchUsers();
                } else {
                    setUsers(prev => prev.map(item => item.id_profesor === u.id_profesor ? { ...item, elegible: nextVal } : item));
                }
            } catch (err: any) {
                setError(err?.response?.data?.message || err?.message || 'No se pudo actualizar la elegibilidad del usuario.');
            }
        },
        estadoEstudiante,
        setEstadoEstudiante,
        origenEstudiante,
        setOrigenEstudiante,
        departamento,
        setDepartamento,
        availableDepartments,
        page,
        setPage,
        pageSize,
        totalCount,
        totalPages,
        loading,
        updating,
        selectedUser,
        setSelectedUser,
        detailUser,
        setDetailUser,
        lastActiveUserId,
        setLastActiveUserId,
        error,
        setError,
        pendingUserDraft,
        setPendingUserDraft,
        confirmDialog,
        setConfirmDialog,
        searchInputRef,
        isOverlayMouseDownRef,
        fetchUsers,
        handleCloseDetail,
        handleRestoreUserDraft,
        handleDiscardUserDraft,
        handleRoleToggle
    };
};
