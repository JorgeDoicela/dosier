import api from '../api/axios_config';
import type { ObsoleteDoc } from '../pages/Admin/DocumentMaintenance/documentMaintenanceTypes';

export type { ObsoleteDoc };

export interface PurgeAllResultDto {
    count: number;
}

// ─────────────────────────────────────────────────────────────
//  Servicio de Mantenimiento de Documentos
// ─────────────────────────────────────────────────────────────

export const documentMaintenanceService = {
    /**
     * Obtiene el diagnóstico de almacenamiento y versiones obsoletas de documentos físicos.
     */
    getDiagnosis: (): Promise<ObsoleteDoc[]> =>
        api.get<ObsoleteDoc[]>('/documents/instances/maintenance/diagnose').then(r => r.data || []),

    /**
     * Purga el archivo PDF físico de una versión documental obsoleta específica.
     */
    purgeSingle: (uuid: string): Promise<any> =>
        api.post(`/documents/instances/maintenance/purge/${encodeURIComponent(uuid)}`).then(r => r.data),

    /**
     * Ejecuta la purga masiva de versiones obsoletas no protegidas ni de respaldo inmediato.
     */
    purgeAll: (): Promise<PurgeAllResultDto> =>
        api.post<PurgeAllResultDto>('/documents/instances/maintenance/purge-all').then(r => r.data),
};

export default documentMaintenanceService;
