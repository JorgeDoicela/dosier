import React from 'react';
import { HardDrive } from 'lucide-react';
import { useDocumentMaintenance } from './DocumentMaintenance/useDocumentMaintenance';
import { ObsoleteVersionsTab } from './DocumentMaintenance/ObsoleteVersionsTab';

interface DocumentMaintenancePageProps {
    isEmbedded?: boolean;
}

const DocumentMaintenancePage: React.FC<DocumentMaintenancePageProps> = ({ isEmbedded = false }) => {
    const {
        docs,
        loadingDocs,
        actionLoading,
        bulkLoading,
        searchTermDocs,
        setSearchTermDocs,
        handlePurgeSingle,
        handlePurgeAll,
        totalPhysicalBytesDocs,
        totalPendingCountDocs,
        totalPurgedCountDocs,
        formatSize,
        formatDate,
        filteredDocs,
    } = useDocumentMaintenance();

    return (
        <div className={isEmbedded ? "space-y-6 animate-fade-up mt-2" : "min-h-screen bg-[#f8fafc] dark:bg-[#0b0d11] p-6 md:p-8 space-y-8 animate-fade-up"}>
            {!isEmbedded && (
                <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-border-thin/60 pb-6 mb-6 gap-4">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 text-[10px] font-semibold text-text-dim uppercase tracking-[0.3em]">
                            <HardDrive size={12} className="text-[#0070f3]" />
                            <span>Almacenamiento Documental</span>
                        </div>
                        <h1 className="text-2xl md:text-3xl font-semibold text-text-main tracking-tight">Mantenimiento de Versiones Documentales</h1>
                        <p className="text-xs md:text-sm text-text-dim max-w-2xl leading-relaxed">
                            Supervisión de versiones físicas de documentos y depuración controlada conforme a retención CACES.
                        </p>
                    </div>
                </header>
            )}

            <ObsoleteVersionsTab
                docs={docs}
                filteredDocs={filteredDocs}
                loadingDocs={loadingDocs}
                searchTermDocs={searchTermDocs}
                setSearchTermDocs={setSearchTermDocs}
                bulkLoading={bulkLoading}
                actionLoading={actionLoading}
                handlePurgeAll={handlePurgeAll}
                handlePurgeSingle={handlePurgeSingle}
                totalPhysicalBytesDocs={totalPhysicalBytesDocs}
                totalPendingCountDocs={totalPendingCountDocs}
                totalPurgedCountDocs={totalPurgedCountDocs}
                formatSize={formatSize}
                formatDate={formatDate}
            />
        </div>
    );
};

export default DocumentMaintenancePage;
