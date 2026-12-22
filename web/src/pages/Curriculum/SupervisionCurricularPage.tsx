import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/Common/PageHeader';
import { PageContainer } from '../../components/Common/PageContainer';
import { SupervisionExpedientesTray } from './components/SupervisionExpedientesTray';
import { ScopeDocumentsPanel } from './components/ScopeDocumentsPanel';
import { documentPortfolioService } from '../../services/documentPortfolioService';

type SupervisionTab = 'expedientes' | 'gestion_carrera' | 'docente' | 'institucional';

const parseTabParam = (tab: string | null): SupervisionTab => {
    if (tab === 'gestion_carrera' || tab === 'gestion-carrera') return 'gestion_carrera';
    if (tab === 'docente') return 'docente';
    if (tab === 'institucional') return 'institucional';
    // Retrocompatibilidad: ?tab=pea, ?tab=portafolio, ?tab=multi-documento convergen en Expedientes de Asignatura
    return 'expedientes';
};

export const SupervisionCurricularPage: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const [activeTab, setActiveTab] = useState<SupervisionTab>(() => parseTabParam(searchParams.get('tab')));
    const [hasCarreraTemplates, setHasCarreraTemplates] = useState<boolean>(false);
    const [hasDocenteTemplates, setHasDocenteTemplates] = useState<boolean>(false);
    const [hasInstitucionalTemplates, setHasInstitucionalTemplates] = useState<boolean>(false);

    useEffect(() => {
        let mounted = true;
        void Promise.all([
            documentPortfolioService.getTemplateCatalog('CARRERA').catch(() => []),
            documentPortfolioService.getTemplateCatalog('DOCENTE').catch(() => []),
            documentPortfolioService.getTemplateCatalog('INSTITUCIONAL').catch(() => []),
        ]).then(([carreraList, docenteList, instList]) => {
            if (!mounted) return;
            const hasC = Array.isArray(carreraList) && carreraList.length > 0;
            const hasD = Array.isArray(docenteList) && docenteList.length > 0;
            const hasI = Array.isArray(instList) && instList.length > 0;
            setHasCarreraTemplates(hasC);
            setHasDocenteTemplates(hasD);
            setHasInstitucionalTemplates(hasI);

            setActiveTab((prev) => {
                if (prev === 'gestion_carrera' && !hasC) return 'expedientes';
                if (prev === 'docente' && !hasD) return 'expedientes';
                if (prev === 'institucional' && !hasI) return 'expedientes';
                return prev;
            });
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
        if (tab === 'expedientes') {
            next.delete('tab');
        } else {
            next.set('tab', tab);
        }
        setSearchParams(next, { replace: true });
    };

    const showScopeTabs = hasCarreraTemplates || hasDocenteTemplates || hasInstitucionalTemplates;

    return (
        <PageContainer>
            <PageHeader
                title="Revisión y Supervisión Curricular"
                description="Revisión multi-documento por expediente de asignatura e instrumentos de gestión académica."
                className="mb-0"
            />

            {showScopeTabs && (
                <div className="border-b border-slate-200 dark:border-zinc-800">
                    <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Ámbitos de supervisión">
                        <button
                            type="button"
                            onClick={() => handleSelectTab('expedientes')}
                            className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                activeTab === 'expedientes'
                                    ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                            }`}
                        >
                            Expedientes de Asignatura
                        </button>
                        {hasCarreraTemplates && (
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
                        {hasDocenteTemplates && (
                            <button
                                type="button"
                                onClick={() => handleSelectTab('docente')}
                                className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                    activeTab === 'docente'
                                        ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                }`}
                            >
                                Documentos Docentes
                            </button>
                        )}
                        {hasInstitucionalTemplates && (
                            <button
                                type="button"
                                onClick={() => handleSelectTab('institucional')}
                                className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                                    activeTab === 'institucional'
                                        ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                }`}
                            >
                                Institucional
                            </button>
                        )}
                    </nav>
                </div>
            )}

            {activeTab === 'expedientes' && <SupervisionExpedientesTray />}
            {activeTab === 'gestion_carrera' && (
                <ScopeDocumentsPanel
                    scopeType="CARRERA"
                    title="Documentos de Gestión de Carrera"
                    reviewMode
                />
            )}
            {activeTab === 'docente' && (
                <ScopeDocumentsPanel
                    scopeType="DOCENTE"
                    title="Documentos de Ámbito Docente"
                    reviewMode
                />
            )}
            {activeTab === 'institucional' && (
                <ScopeDocumentsPanel
                    scopeType="INSTITUCIONAL"
                    title="Documentos Institucionales"
                    reviewMode
                />
            )}
        </PageContainer>
    );
};

export default SupervisionCurricularPage;
