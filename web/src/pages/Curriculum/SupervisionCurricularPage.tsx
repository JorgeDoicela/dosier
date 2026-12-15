import React, { useState } from 'react';
import { PageHeader } from '../../components/Common/PageHeader';
import { PeaSupervisionTray } from './components/PeaSupervisionTray';
import { MultiDocumentSupervisionTray } from './components/MultiDocumentSupervisionTray';
import { ScopeDocumentsPanel } from './components/ScopeDocumentsPanel';

type SupervisionTab = 'pea' | 'portafolio' | 'gestion_carrera';

export const SupervisionCurricularPage: React.FC = () => {
    const [activeTab, setActiveTab] = useState<SupervisionTab>('pea');

    return (
        <main className="flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] p-6 md:p-8 overflow-y-auto space-y-6">
            <PageHeader
                title="Supervisión y Portafolio Curricular"
                description="Supervisión de Programas de Estudio de la Asignatura (PEA), instrumentos del portafolio docente e informes de gestión de carrera."
            />

            <div className="border-b border-slate-200 dark:border-zinc-800">
                <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Vistas de supervisión">
                    <button
                        type="button"
                        onClick={() => setActiveTab('pea')}
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                            activeTab === 'pea'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        Programas de Estudio (PEA)
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('portafolio')}
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                            activeTab === 'portafolio'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        Portafolio Multi-Documento
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('gestion_carrera')}
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                            activeTab === 'gestion_carrera'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        Gestión de Carrera
                    </button>
                </nav>
            </div>

            {activeTab === 'pea' && <PeaSupervisionTray />}
            {activeTab === 'portafolio' && <MultiDocumentSupervisionTray />}
            {activeTab === 'gestion_carrera' && (
                <ScopeDocumentsPanel
                    scopeType="CARRERA"
                    title="Documentos de Gestión de Carrera"
                />
            )}
        </main>
    );
};

export default SupervisionCurricularPage;
