import React from 'react';
import { HardDrive } from 'lucide-react';
import { PageHeader } from '../../components/Common/PageHeader';
import { PageContainer } from '../../components/Common/PageContainer';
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

    const content = (
        <>
            {!isEmbedded && (
                <PageHeader
                    kicker="Almacenamiento Documental"
                    icon={HardDrive}
                    title="Mantenimiento de Versiones Documentales"
                    description="Supervisión de versiones físicas de documentos y depuración controlada conforme a retención CACES."
                    className="mb-0"
                />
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
        </>
    );

    if (isEmbedded) {
        return <div className="space-y-6 animate-fade-up mt-2">{content}</div>;
    }

    return <PageContainer innerClassName="space-y-8 animate-fade-up">{content}</PageContainer>;
};

export default DocumentMaintenancePage;
