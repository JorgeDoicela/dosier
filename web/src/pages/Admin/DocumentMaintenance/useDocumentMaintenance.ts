import { useState, useEffect, useCallback } from 'react';
import { documentMaintenanceService } from '../../../services/documentMaintenanceService';
import { useNotifications } from '../../../api/NotificationsContext';
import { useConfirm } from '../../../api/ConfirmContext';
import { useRealtimeSync } from '../../../hooks/useRealtimeSync';
import type { ObsoleteDoc } from './documentMaintenanceTypes';

export const useDocumentMaintenance = () => {
    const [docs, setDocs] = useState<ObsoleteDoc[]>([]);
    const [loadingDocs, setLoadingDocs] = useState(true);
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [bulkLoading, setBulkLoading] = useState(false);
    const [searchTermDocs, setSearchTermDocs] = useState('');

    const { addToast } = useNotifications();
    const confirm = useConfirm();

    const fetchDiagnosis = useCallback(async () => {
        setLoadingDocs(true);
        try {
            const data = await documentMaintenanceService.getDiagnosis();
            setDocs(data || []);
        } catch (err: any) {
            console.error(err);
            addToast("Error de Diagnóstico", "No se pudo cargar la información de almacenamiento de documentos.", "error");
        } finally {
            setLoadingDocs(false);
        }
    }, [addToast]);

    useEffect(() => {
        fetchDiagnosis();
    }, [fetchDiagnosis]);

    useRealtimeSync({
        onSync: fetchDiagnosis,
        events: ['dosier-projects-changed'],
        heartbeatIntervalMs: 45000
    });

    const handlePurgeSingle = async (uuid: string) => {
        const doc = docs.find(d => d.uuid === uuid);
        if (!doc) return;

        const approved = await confirm({
            title: doc.is_protected_by_retention
                ? "Advertencia: Retención CACES"
                : (doc.is_backup_version ? "Advertencia: Archivo de Respaldo" : "¿Purgar archivo físico?"),
            message: doc.is_protected_by_retention
                ? `Este archivo fue creado recientemente y está protegido por la política de retención obligatoria de evidencias del CACES (5 años). Eliminarlo puede constituir una observación en futuras auditorías de calidad institucional. ¿Deseas forzar su eliminación bajo tu responsabilidad?`
                : (doc.is_backup_version
                    ? `Esta versión (v${doc.version}) es el respaldo recomendado de seguridad inmediatamente anterior al oficial. Si la eliminas, no habrá redundancia física directa para este documento en caso de desastre. ¿Deseas continuar?`
                    : `Esta acción eliminará de forma permanente el PDF físico de la versión preliminar '${doc.document_title}' (v${doc.version}). Los metadatos y el hash SHA-256 de firma se conservarán por auditoría en la base de datos.`),
            confirmText: doc.is_protected_by_retention
                ? "Sí, forzar eliminación"
                : (doc.is_backup_version ? "Entendido, purgar respaldo" : "Sí, purgar archivo"),
            cancelText: "Cancelar",
            variant: "destructive"
        });

        if (!approved) return;

        setActionLoading(uuid);
        try {
            await documentMaintenanceService.purgeSingle(uuid);
            addToast("Archivo Purgado", "El archivo físico ha sido eliminado del almacenamiento con éxito.", "success");
            fetchDiagnosis();
        } catch (err: any) {
            console.error(err);
            addToast("Error al Purgar", err.response?.data?.message ?? "No se pudo eliminar el archivo.", "error");
        } finally {
            setActionLoading(null);
        }
    };

    const handlePurgeAll = async () => {
        const purgeCandidates = docs.filter(d => !d.is_file_purged && !d.is_backup_version && !d.is_protected_by_retention);
        if (purgeCandidates.length === 0) {
            addToast("Sin Archivos Candidatos", "No hay archivos obsoletos aptos para depuración masiva (los archivos creados hace menos de 5 años están retenidos por el CACES y las versiones de respaldo anterior están protegidas).", "info");
            return;
        }

        const approved = await confirm({
            title: "¿Depuración Masiva de PDFs?",
            message: `¿Estás seguro de purgar los ${purgeCandidates.length} archivos físicos de versiones obsoletas? Esta acción liberará espacio. Por seguridad de continuidad, la depuración automática conservará las versiones de respaldo recomendadas y los archivos con menos de 5 años de antigüedad exigidos por el CACES.`,
            confirmText: "Iniciar Depuración Masiva",
            cancelText: "Cancelar",
            variant: "destructive"
        });

        if (!approved) return;

        setBulkLoading(true);
        try {
            const res = await documentMaintenanceService.purgeAll();
            addToast("Depuración Completada", `Se liberaron físicamente ${res.count} archivos obsoletos.`, "success");
            fetchDiagnosis();
        } catch (err: any) {
            console.error(err);
            addToast("Error en Depuración", "Ocurrió un error al ejecutar la purga masiva.", "error");
        } finally {
            setBulkLoading(false);
        }
    };

    const totalPhysicalBytesDocs = docs.reduce((acc, curr) => {
        const isPurged = curr.is_file_purged;
        const size = Number(curr.file_size_bytes || 0);
        return acc + (isPurged ? 0 : (isNaN(size) ? 0 : size));
    }, 0);
    const totalPendingCountDocs = docs.filter(d => !d.is_file_purged).length;
    const totalPurgedCountDocs = docs.filter(d => d.is_file_purged).length;

    const formatSize = (bytes: number) => {
        const num = Number(bytes);
        if (isNaN(num) || num <= 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(num) / Math.log(k));
        return parseFloat((num / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const formatDate = (dateStr: any) => {
        if (!dateStr) return 'N/A';
        try {
            const date = new Date(dateStr);
            if (isNaN(date.getTime())) return 'N/A';
            return date.toLocaleString('es-EC', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return 'N/A';
        }
    };

    const filteredDocs = docs.filter(d => {
        const projTitle = d.project_title || '';
        const docTitle = d.document_title || '';
        const creator = d.created_by || '';
        return projTitle.toLowerCase().includes(searchTermDocs.toLowerCase()) ||
            docTitle.toLowerCase().includes(searchTermDocs.toLowerCase()) ||
            creator.toLowerCase().includes(searchTermDocs.toLowerCase());
    });

    return {
        docs,
        loadingDocs,
        actionLoading,
        bulkLoading,
        searchTermDocs,
        setSearchTermDocs,
        fetchDiagnosis,
        handlePurgeSingle,
        handlePurgeAll,
        totalPhysicalBytesDocs,
        totalPendingCountDocs,
        totalPurgedCountDocs,
        formatSize,
        formatDate,
        filteredDocs,
    };
};
