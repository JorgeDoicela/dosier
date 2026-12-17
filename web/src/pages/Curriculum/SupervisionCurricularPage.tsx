import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/Common/PageHeader';
import { PageContainer } from '../../components/Common/PageContainer';
import { PeaSupervisionTray } from './components/PeaSupervisionTray';
import { MultiDocumentSupervisionTray } from './components/MultiDocumentSupervisionTray';
import { ScopeDocumentsPanel } from './components/ScopeDocumentsPanel';
import { documentPortfolioService } from '../../services/documentPortfolioService';

type SupervisionTab = 'pea' | 'portafolio' | 'gestion_carrera';

const parseTabParam = (tab: string | null): SupervisionTab => {
    if (tab === 'portafolio' || tab === 'multi-documento') return 'portafolio';
    if (tab === 'gestion_carrera' || tab === 'gestion-carrera') return 'gestion_carrera';
    return 'pea';
};

export const SupervisionCurricularPage: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const [activeTab, setActiveTab] = useState<SupervisionTab>(() => parseTabParam(searchParams.get('tab')));
    const [hasGestionCarreraTemplates, setHasGestionCarreraTemplates] = useState<boolean>(false);

    useEffect(() => {
        let mounted = true;
        documentPortfolioService.getTemplateCatalog('CARRERA')
            .then((list) => {
                if (!mounted) return;
                const hasTemplates = Array.isArray(list) && list.length > 0;
                setHasGestionCarreraTemplates(hasTemplates);
                if (!hasTemplates) {
                    setActiveTab((prev) => (prev === 'gestion_carrera' ? 'pea' : prev));
                }
            })
            .catch(() => {
                if (mounted) setHasGestionCarreraTemplates(false);
            });
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        const nextTab = parseTabParam(searchParams.get('tab'));
        setActiveTab(nextTab);
    }, [searchParams]);

    const handleSelectTab = (tab: SupervisionTab) => {
        setActiveTab(tab);
        const next = new URLSearchParams(searchParams);
        if (tab === 'pea') {
            next.delete('tab');
        } else {
            next.set('tab', tab);
        }
        setSearchParams(next, { replace: true });
    };

    return (
        <PageContainer>
            <PageHeader
                title="Supervisión y Portafolio Curricular"
                description="Supervisión de Programas de Estudio de la Asignatura (PEA), instrumentos del portafolio docente e informes de gestión de carrera."
                className="mb-0"
            />

            <div className="border-b border-slate-200 dark:border-zinc-800">
                <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Vistas de supervisión">
                    <button
                        type="button"
                        onClick={() => handleSelectTab('pea')}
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
                        onClick={() => handleSelectTab('portafolio')}
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                            activeTab === 'portafolio'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        Portafolio Multi-Documento
                    </button>
                    {hasGestionCarreraTemplates && (
                        <button
                            type="button"
                            onClick={() => handleSelectTab('gestion_carrera')}
                            className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                activeTab === 'gestion_carrera'
                                    ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                            }`}
                        >
                            Gestión de Carrera
                        </button>
                    )}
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
        </PageContainer>
    );
};

export default SupervisionCurricularPage;
