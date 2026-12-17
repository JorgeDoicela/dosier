import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    documentPortfolioService,
    type PortfolioTemplateAnalytics,
    type PortfolioTrayItem,
} from '../../../../services/documentPortfolioService';
import { buildWorkspacePath } from '../../../../core/documents/templateUrl';
import { cleanTemplateTitle } from '../../../Curriculum/Expediente/expedienteUtils';

export const PortfolioPendientesWidget: React.FC = () => {
    const navigate = useNavigate();
    const [analytics, setAnalytics] = useState<PortfolioTemplateAnalytics[]>([]);
    const [pendingItems, setPendingItems] = useState<PortfolioTrayItem[]>([]);
    const [loading, setLoading] = useState(true);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [an, tray] = await Promise.all([
                documentPortfolioService.getPortfolioAnalytics().catch(() => []),
                documentPortfolioService.getPortfolioTray({ workflowState: 'EnRevision' }).catch(() => []),
            ]);
            const nonPeaAnalytics = (an || []).filter(
                (a) => a.template_code.toUpperCase() !== 'PEA_OFICIAL'
            );
            const nonPeaPending = (tray || []).filter(
                (t) => t.template_code.toUpperCase() !== 'PEA_OFICIAL'
            );
            setAnalytics(nonPeaAnalytics);
            setPendingItems(nonPeaPending);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const totalEnRevision = pendingItems.length;
    const totalDocumentos = analytics.reduce((acc, a) => acc + a.total, 0);

    return (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                        Portafolio Multi-Documento
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Plan Analítico, Proyecto Documental, Tutorías e informes
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => navigate('/documentacion?tab=portafolio')}
                    className="text-xs font-medium text-[#0070f3] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                >
                    Ver todos
                </button>
            </div>

            {loading ? (
                <div className="space-y-2 py-1">
                    <div className="h-8 bg-slate-100 dark:bg-zinc-900 rounded-md animate-pulse" />
                    <div className="h-8 bg-slate-100 dark:bg-zinc-900 rounded-md animate-pulse" />
                </div>
            ) : pendingItems.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-zinc-800 -mx-2">
                    {pendingItems.slice(0, 4).map((item) => (
                        <div
                            key={item.uuid}
                            className="py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-zinc-900/60 rounded-lg transition-colors"
                        >
                            <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                                    {cleanTemplateTitle(item.title || item.template_name)}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                                    {[item.nombre_asignatura, item.nombre_docente].filter(Boolean).join(' · ') || cleanTemplateTitle(item.template_name)}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => navigate(buildWorkspacePath(item.template_code, item.uuid, '', '/documentacion'))}
                                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer shrink-0"
                            >
                                Revisar
                            </button>
                        </div>
                    ))}
                </div>
            ) : totalDocumentos > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                    {analytics.slice(0, 4).map((row) => (
                        <div key={row.template_code} className="py-2 flex items-center justify-between gap-2">
                            <span className="text-slate-700 dark:text-zinc-300 truncate">
                                {cleanTemplateTitle(row.template_name)}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                                {row.aprobado}/{row.total} aprob.
                            </span>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="py-4 text-center text-xs text-slate-500 dark:text-zinc-400 rounded-lg border border-dashed border-slate-200 dark:border-zinc-800">
                    Sin documentos adicionales pendientes de revisión.
                </div>
            )}

            {totalEnRevision > 4 && (
                <div className="pt-1 text-right">
                    <button
                        type="button"
                        onClick={() => navigate('/documentacion?tab=portafolio')}
                        className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-[#0070f3] cursor-pointer"
                    >
                        +{totalEnRevision - 4} documentos más en revisión
                    </button>
                </div>
            )}
        </div>
    );
};
