import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/AuthContext';
import { solicitudesService } from '../../services/solicitudesService';
import { SolicitudesHeader } from './components/SolicitudesHeader';
import { SolicitudBentoCard } from './components/SolicitudBentoCard';
import { PageContainer } from '../../components/Common/PageContainer';
import { SurfaceCard } from '../../components/Common/SurfaceCard';
import type { SolicitudTramiteItem } from './types';

export const SolicitudesPage: React.FC = () => {
    const navigate = useNavigate();
    const { 
        roles, 
        isAdmin 
    } = useAuth();

    // Obtener catálogo adaptado al rol del usuario
    const tramitesDisponibles = useMemo(() => {
        const userRolesList = roles || [];
        return solicitudesService.getTramitesPorRoles(userRolesList, isAdmin);
    }, [roles, isAdmin]);

    // Ejecución de acciones de trámite (redirección directa al canal operativo)
    const handleEjecutarAccion = (tramite: SolicitudTramiteItem) => {
        if (tramite.rutaDestino) {
            navigate(tramite.rutaDestino);
        }
    };

    return (
        <PageContainer>
            {/* Cabecera institucional */}
            <SolicitudesHeader />

            {/* Catálogo de Canales y Trámites Curriculares */}
            {tramitesDisponibles.length === 0 ? (
                <SurfaceCard variant="dashed" className="p-12 text-center">
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                        No se encontraron canales de tramitación disponibles para su perfil curricular.
                    </p>
                </SurfaceCard>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {tramitesDisponibles.map(tramite => (
                        <SolicitudBentoCard
                            key={tramite.id}
                            tramite={tramite}
                            onEjecutarAccion={handleEjecutarAccion}
                        />
                    ))}
                </div>
            )}
        </PageContainer>
    );
};

export default SolicitudesPage;
