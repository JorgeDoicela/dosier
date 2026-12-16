import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../api/AuthContext';
import { FullscreenLoader } from '../../components/Common/FullscreenLoader';
import { RoleFlowBanner, type RolSimulado } from './Roles/Components/RoleFlowBanner';
import { CoordAcadDashboard } from './Roles/CoordAcadDashboard';
import { CoordCarreraDashboard } from './Roles/CoordCarreraDashboard';
import { DocentePeaDashboard } from './Roles/DocentePeaDashboard';
import { VicerrectorDashboard } from './Roles/VicerrectorDashboard';
import { AdminPeaDashboard } from './Roles/AdminPeaDashboard';

const Dashboard: React.FC = () => {
    const { isAdmin, isVicerrector, isCoordAcad, isCoordCarrera, isDocente, activeRole, isLoading, user, roleDisplayName } = useAuth();

    // Determinar el rol por defecto según la sesión activa o el rol seleccionado
    const defaultRol = useMemo<RolSimulado>(() => {
        if (isAdmin && activeRole === 'dosier_admin') return 'ADMIN';
        if (activeRole === 'dosier_vicerrector' && (isAdmin || isVicerrector)) return 'VICERRECTOR';
        if (activeRole === 'dosier_coord_acad' && (isAdmin || isCoordAcad)) return 'COORD_ACAD';
        if (activeRole === 'dosier_coord_carrera' && (isAdmin || isCoordCarrera)) return 'COORD_CARRERA';
        if (activeRole === 'dosier_docente' && (isAdmin || isDocente)) return 'DOCENTE';

        if (isAdmin) return 'ADMIN';
        if (isVicerrector) return 'VICERRECTOR';
        if (isCoordAcad) return 'COORD_ACAD';
        if (isCoordCarrera) return 'COORD_CARRERA';
        if (isDocente) return 'DOCENTE';
        return 'DOCENTE';
    }, [activeRole, isAdmin, isVicerrector, isCoordAcad, isCoordCarrera, isDocente]);

    const [rolSimulado, setRolSimulado] = useState<RolSimulado>(defaultRol);

    useEffect(() => {
        setRolSimulado(defaultRol);
    }, [defaultRol]);

    if (isLoading) {
        return <FullscreenLoader message="Cargando panel de control y circuito curricular..." />;
    }

    // Para usuarios regulares (Docentes, Coordinadores, Vicerrector): vista limpia y directa según el rol activo
    if (!isAdmin) {
        return (
            <main className="flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] transition-colors duration-200">
                <div className="max-w-[1440px] mx-auto p-4 md:p-8 space-y-6">
                    {defaultRol === 'VICERRECTOR' && <VicerrectorDashboard />}
                    {defaultRol === 'COORD_ACAD' && <CoordAcadDashboard />}
                    {defaultRol === 'COORD_CARRERA' && <CoordCarreraDashboard />}
                    {defaultRol === 'DOCENTE' && <DocentePeaDashboard />}
                    {!['VICERRECTOR', 'COORD_ACAD', 'COORD_CARRERA', 'DOCENTE'].includes(defaultRol) && (
                        isVicerrector ? <VicerrectorDashboard /> :
                        isCoordAcad ? <CoordAcadDashboard /> :
                        isCoordCarrera ? <CoordCarreraDashboard /> :
                        <DocentePeaDashboard />
                    )}
                </div>
            </main>
        );
    }

    // Para el Superadministrador / Desarrollador: consola con selector de flujo de roles para auditar y verificar el sistema
    return (
        <main className="flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] transition-colors duration-200">
            <div className="max-w-[1440px] mx-auto p-4 md:p-8 space-y-6">
                {/* Selector Segmentado de Roles Exclusivo para Superadministrador */}
                <RoleFlowBanner
                    rolActivo={rolSimulado}
                    onCambiarRol={setRolSimulado}
                />

                {/* Vistas Limpias de Gestión por Rol Simulado */}
                <div>
                    {rolSimulado === 'COORD_ACAD' && <CoordAcadDashboard />}
                    {rolSimulado === 'COORD_CARRERA' && <CoordCarreraDashboard />}
                    {rolSimulado === 'DOCENTE' && <DocentePeaDashboard />}
                    {rolSimulado === 'VICERRECTOR' && <VicerrectorDashboard />}
                    {rolSimulado === 'ADMIN' && <AdminPeaDashboard onCambiarRol={setRolSimulado} />}
                </div>
            </div>
        </main>
    );
};

export default Dashboard;
