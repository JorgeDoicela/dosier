import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../services/authService';
import { notificacionesService } from '../services/notificacionesService';

export interface User {
    id_referencia: string;
    nombre_completo: string;
    role: string;
    tipo_usuario: string;
    permissions: string[];
    administrador: boolean;
    roles: string[];
    usuario?: string;
    id_usuario?: number;
    id_sigafi?: string;
    idSigafi?: string;
    id?: number | string;
    role_codes?: string[];
    acepto_lopdp?: boolean;
}

export const ROLE_DISPLAY_NAMES: Record<string, string> = {
    dosier_admin: 'Administrador del Sistema',
    dosier_vicerrector: 'Vicerrectorado Académico',
    dosier_coord_acad: 'Coordinación Académica',
    dosier_coord_carrera: 'Coordinación de Carrera',
    dosier_docente: 'Docente',
};

export const ROLE_HIERARCHY_WEIGHT: Record<string, number> = {
    dosier_admin: 5,
    dosier_vicerrector: 4,
    dosier_coord_acad: 3,
    dosier_coord_carrera: 2,
    dosier_docente: 1,
};

export const resolveCanonicalRole = (userRoles: string[], currentIsAdmin: boolean): string => {
    const normalizedUserRoles = (userRoles || []).map(r => r.toLowerCase());
    if (currentIsAdmin) {
        const stored = localStorage.getItem('dosier_active_role')?.toLowerCase();
        if (stored && (stored in ROLE_DISPLAY_NAMES || normalizedUserRoles.includes(stored))) {
            localStorage.setItem('dosier_active_role', stored);
            return stored;
        }
        return 'dosier_admin';
    }

    if (normalizedUserRoles.length === 0) {
        localStorage.removeItem('dosier_active_role');
        return '';
    }
    // Para usuarios no-administradores, se asigna exclusivamente el rol de mayor jerarquía y se purga cualquier override residual
    const sorted = [...normalizedUserRoles].sort((a, b) => (ROLE_HIERARCHY_WEIGHT[b] || 0) - (ROLE_HIERARCHY_WEIGHT[a] || 0));
    const canonical = sorted[0];
    localStorage.setItem('dosier_active_role', canonical);
    return canonical;
};

export interface RoleOption {
    code: string;
    name: string;
}

interface AuthContextType {
    user: User | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    login: (credentials: any) => Promise<User>;
    loginWithMicrosoft: (idToken: string) => Promise<User>;
    logout: () => Promise<void>;
    refreshUser: () => Promise<void>;
    hasPermission: (module: string, operation: string) => boolean;
    roles: string[];
    availableRoles: RoleOption[];
    activeRole: string;
    setActiveRole: (roleCode: string) => void;
    isAdmin: boolean;
    isDocente: boolean;
    isCoordCarrera: boolean;
    isCoordAcad: boolean;
    isVicerrector: boolean;
    isEstudiante: boolean;
    isRevisor: boolean;
    roleDisplayName: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [activeRole, setActiveRoleState] = useState<string>(() => {
        return (localStorage.getItem('dosier_active_role') || '').toLowerCase();
    });

    const roles = React.useMemo(() => {
        if (!user) return [];
        const rawRoles = user.roles || (user.role ? [user.role] : []);
        return rawRoles.map(r => r.toLowerCase());
    }, [user]);

    const isAdmin = React.useMemo(() => {
        return Boolean(user?.administrador || roles.includes('dosier_admin') || roles.includes('admin'));
    }, [user, roles]);

    const availableRoles = React.useMemo<RoleOption[]>(() => {
        // Solo el Administrador tiene la potestad de conmutar de rol institucional para fines de supervisión y auditoría
        if (!isAdmin) {
            return [];
        }

        return Object.keys(ROLE_DISPLAY_NAMES).map(code => ({
            code,
            name: ROLE_DISPLAY_NAMES[code]
        })).sort((a, b) => (ROLE_HIERARCHY_WEIGHT[b.code] || 0) - (ROLE_HIERARCHY_WEIGHT[a.code] || 0));
    }, [isAdmin]);

    const setActiveRole = useCallback((roleCode: string) => {
        if (!isAdmin) {
            console.warn('Operación bloqueada: sólo el Administrador puede cambiar el rol institucional activo.');
            return;
        }
        const normalized = roleCode.toLowerCase();
        setActiveRoleState(normalized);
        localStorage.setItem('dosier_active_role', normalized);
    }, [isAdmin]);

    const refreshUser = useCallback(async () => {
        if (!localStorage.getItem('dosier_logged_in')) {
            setUser(null);
            setIsLoading(false);
            return;
        }
        try {
            const data = await authService.getMe();
            const normalized: User = {
                ...data,
                roles: data.role_codes || data.roles || [],
                role: data.role_codes?.[0] || data.role,
                acepto_lopdp: data.acepto_lopdp !== undefined ? data.acepto_lopdp : data.aceptoLopdp
            };
            setUser(normalized);

            const userRoles = (normalized.role_codes || normalized.roles || []).map((r: string) => r.toLowerCase());
            const userIsAdmin = Boolean(normalized.administrador || userRoles.includes('dosier_admin') || userRoles.includes('admin'));
            const canonicalRole = resolveCanonicalRole(userRoles, userIsAdmin);
            setActiveRoleState(canonicalRole);
        } catch (error: any) {
            setUser(null);
            localStorage.removeItem('dosier_logged_in');
            localStorage.removeItem('dosier_active_role');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        // Ejecución única al montar el proveedor
        refreshUser();
    }, [refreshUser]);

    const login = async (credentials: any) => {
        const data = await authService.login(credentials);

        const normalizedUser: User = {
            ...data,
            roles: data.role_codes || data.roles || [],
            role: data.role_codes?.[0] || data.role,
            acepto_lopdp: data.acepto_lopdp !== undefined ? data.acepto_lopdp : data.aceptoLopdp
        };

        setUser(normalizedUser);
        localStorage.setItem('dosier_logged_in', 'true');

        const userRoles = (normalizedUser.role_codes || normalizedUser.roles || []).map((r: string) => r.toLowerCase());
        const userIsAdmin = Boolean(normalizedUser.administrador || userRoles.includes('dosier_admin') || userRoles.includes('admin'));
        const canonicalRole = resolveCanonicalRole(userRoles, userIsAdmin);
        setActiveRoleState(canonicalRole);

        return normalizedUser;
    };

    const loginWithMicrosoft = useCallback(async (idToken: string) => {
        const data = await authService.loginWithMicrosoft(idToken);

        const normalizedUser: User = {
            ...data,
            roles: data.role_codes || data.roles || [],
            role: data.role_codes?.[0] || data.role,
            acepto_lopdp: data.acepto_lopdp !== undefined ? data.acepto_lopdp : data.aceptoLopdp
        };

        setUser(normalizedUser);
        localStorage.setItem('dosier_logged_in', 'true');

        const userRoles = (normalizedUser.role_codes || normalizedUser.roles || []).map((r: string) => r.toLowerCase());
        const userIsAdmin = Boolean(normalizedUser.administrador || userRoles.includes('dosier_admin') || userRoles.includes('admin'));
        const canonicalRole = resolveCanonicalRole(userRoles, userIsAdmin);
        setActiveRoleState(canonicalRole);

        return normalizedUser;
    }, []);

    const logout = async () => {
        setUser(null);
        setActiveRoleState('');
        localStorage.removeItem('dosier_logged_in');
        localStorage.removeItem('dosier_active_role');
        localStorage.removeItem('web_push_active');

        (async () => {
            try {
                await authService.logout().catch(() => { });
            } catch (err) {
                console.error('Error procesando deslogueo en segundo plano:', err);
            }
        })();
    };

    const hasPermission = useCallback((module: string, operation: string): boolean => {
        if (!user || !user.permissions) return false;
        const target = `${module}:${operation}`.toLowerCase();
        return user.permissions.some(p => p.toLowerCase() === target);
    }, [user]);

    const isDocente = React.useMemo(() => {
        return roles.includes('dosier_docente') || roles.includes('docente');
    }, [roles]);

    const isCoordCarrera = React.useMemo(() => {
        return roles.includes('dosier_coord_carrera') || roles.includes('coordinador_carrera');
    }, [roles]);

    const isCoordAcad = React.useMemo(() => {
        return roles.includes('dosier_coord_acad') || roles.includes('coordinador_academico');
    }, [roles]);

    const isVicerrector = React.useMemo(() => {
        return roles.includes('dosier_vicerrector') || roles.includes('vicerrector');
    }, [roles]);

    const isEstudiante = false;

    const isRevisor = React.useMemo(() => {
        return isCoordCarrera || isCoordAcad || isVicerrector;
    }, [isCoordCarrera, isCoordAcad, isVicerrector]);

    const roleDisplayName = React.useMemo(() => {
        const isActiveRoleAllowed = Boolean(
            activeRole &&
            ROLE_DISPLAY_NAMES[activeRole] &&
            (isAdmin || roles.includes(activeRole))
        );
        if (isActiveRoleAllowed) {
            return ROLE_DISPLAY_NAMES[activeRole];
        }
        if (isAdmin) return ROLE_DISPLAY_NAMES.dosier_admin;
        if (isVicerrector) return ROLE_DISPLAY_NAMES.dosier_vicerrector;
        if (isCoordAcad) return ROLE_DISPLAY_NAMES.dosier_coord_acad;
        if (isCoordCarrera) return ROLE_DISPLAY_NAMES.dosier_coord_carrera;
        if (isDocente) return ROLE_DISPLAY_NAMES.dosier_docente;
        return 'Usuario Institucional';
    }, [activeRole, isAdmin, roles, isVicerrector, isCoordAcad, isCoordCarrera, isDocente]);

    return (
        <AuthContext.Provider value={{
            user,
            isAuthenticated: !!user,
            isLoading,
            login,
            loginWithMicrosoft,
            logout,
            refreshUser,
            hasPermission,
            roles,
            availableRoles,
            activeRole,
            setActiveRole,
            isAdmin,
            isDocente,
            isCoordCarrera,
            isCoordAcad,
            isVicerrector,
            isEstudiante,
            isRevisor,
            roleDisplayName
        }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
