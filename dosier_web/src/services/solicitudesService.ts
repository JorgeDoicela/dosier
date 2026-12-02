import { 
    MessageSquarePlus 
} from 'lucide-react';
import type { 
    SolicitudTramiteItem 
} from '../pages/Solicitudes/types';

/**
 * Catálogo canónico de canales y trámites operativos del ISTPET.
 */
export const CATALOGO_TRAMITES_OFICIALES: SolicitudTramiteItem[] = [
    {
        id: 'incidencia_curricular',
        titulo: 'Buzón de Incidencias Curriculares',
        descripcion: 'Canal para reportar inconsistencias en horas distributivas de SIGAFI, soporte técnico e incidencias curriculares.',
        icono: MessageSquarePlus,
        categoria: 'soporte',
        rolesPermitidos: ['dosier_docente', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector', 'dosier_admin'],
        tipoAccion: 'ruta',
        rutaDestino: '/incidencias'
    }
];

export const solicitudesService = {
    /**
     * Retorna los trámites disponibles filtrados por los roles del usuario.
     */
    getTramitesPorRoles: (userRoles: string[], isAdmin = false): SolicitudTramiteItem[] => {
        if (isAdmin) return CATALOGO_TRAMITES_OFICIALES;
        const normalizedUserRoles = userRoles.map(r => r.toLowerCase());
        return CATALOGO_TRAMITES_OFICIALES.filter(tramite => 
            tramite.rolesPermitidos.some(r => normalizedUserRoles.includes(r.toLowerCase()))
        );
    }
};
