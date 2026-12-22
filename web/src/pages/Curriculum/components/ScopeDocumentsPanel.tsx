import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    documentPortfolioService,
    type PortfolioDocumentSummary,
    type TemplateCatalogItem,
} from '../../../services/documentPortfolioService';
import { buildWorkspacePath } from '../../../core/documents/templateUrl';
import { useNotifications } from '../../../api/NotificationsContext';
import { cleanTemplateTitle } from '../Expediente/expedienteUtils';

interface ScopeDocumentsPanelProps {
    scopeType: 'DOCENTE' | 'CARRERA' | 'INSTITUCIONAL';
    idPeriodo?: string | null;
    idCarrera?: number | null;
    title: string;
    readOnly?: boolean;
    reviewMode?: boolean;
}

const getStatusStyle = (state: string) => {
    const s = (state || '').toLowerCase();
    if (s === 'aprobado') return { label: 'Aprobado', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' };
    if (s === 'observado') return { label: 'Con observaciones', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' };
    if (s === 'enrevision' || s === 'corregido' || s === 'revisadocoord' || s === 'revisadoacad') {
        return { label: 'En revisión', dot: 'bg-[#0070f3]', text: 'text-[#0070f3] dark:text-blue-400' };
    }
    return { label: 'Borrador', dot: 'bg-slate-400', text: 'text-slate-600 dark:text-zinc-300' };
};

export const ScopeDocumentsPanel: React.FC<ScopeDocumentsPanelProps> = ({
    scopeType,
    idPeriodo,
    idCarrera,
    title,
    readOnly = false,
    reviewMode = false,
}) => {
    const navigate = useNavigate();
    const { showToast } = useNotifications();
    const [templates, setTemplates] = useState<TemplateCatalogItem[]>([]);
    const [documents, setDocuments] = useState<PortfolioDocumentSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [creatingCode, setCreatingCode] = useState<string | null>(null);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [tpls, docs] = await Promise.all([
                documentPortfolioService.getTemplateCatalog(scopeType),
                documentPortfolioService.getScopeDocuments(scopeType, {
                    idPeriodo: idPeriodo || undefined,
                    idCarrera: idCarrera ?? undefined,
                }),
            ]);
            setTemplates(tpls);
            setDocuments(docs);
        } catch {
            showToast({
                title: 'Error al cargar documentos',
                body: 'No se pudo consultar el portafolio para este ámbito.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    }, [scopeType, idPeriodo, idCarrera, showToast]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const returnPath = scopeType === 'CARRERA' ? '/documentacion' : '/documentacion/mis-proyectos';

    const handleCreate = async (tpl: TemplateCatalogItem) => {
        try {
            setCreatingCode(tpl.code);
            const res = await documentPortfolioService.createPortfolioInstance({
                template_code: tpl.code,
                id_periodo: idPeriodo || undefined,
                id_carrera: idCarrera ?? undefined,
            });
            if (!res.success || !res.document) {
                showToast({
                    title: 'No se pudo crear',
                    body: res.error || 'Ya existe un registro activo para este período.',
                    type: 'warning',
                });
                return;
            }
            navigate(buildWorkspacePath(res.document.template_code, res.document.uuid, '', returnPath));
        } catch {
            showToast({
                title: 'Error al crear documento',
                body: 'No se pudo inicializar el instrumento solicitado.',
                type: 'error',
            });
        } finally {
            setCreatingCode(null);
        }
    };

    if (loading) {
        return (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 text-xs text-slate-500 dark:text-zinc-400">
                Cargando {title.toLowerCase()}...
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                            <th className="py-3 px-4">Documento</th>
                            <th className="py-3 px-4">Estado</th>
                            <th className="py-3 px-4">Firmas</th>
                            <th className="py-3 px-4 text-right">Acción</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {templates.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="py-6 px-4 text-xs text-slate-500 dark:text-zinc-400">
                                    No hay plantillas institucionales configuradas para este ámbito.
                                </td>
                            </tr>
                        ) : (
                            templates.map((tpl) => {
                                const matching = documents.filter((d) => d.template_code === tpl.code);
                                const primary = matching[0];
                                const visual = primary ? getStatusStyle(primary.workflow_state) : null;

                                return (
                                    <tr key={tpl.code} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors">
                                        <td className="py-3.5 px-4">
                                            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                                {cleanTemplateTitle(tpl.name)}
                                            </div>
                                            {tpl.description && (
                                                <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                                                    {tpl.description}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3.5 px-4">
                                            {visual ? (
                                                <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${visual.text}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${visual.dot}`} />
                                                    <span>{visual.label}</span>
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-zinc-400">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-zinc-700" />
                                                    <span>Sin iniciar</span>
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-zinc-400">
                                            {primary ? `${primary.firmas_completadas} / ${primary.firmas_requeridas}` : '—'}
                                        </td>
                                        <td className="py-3.5 px-4 text-right">
                                            {primary ? (
                                                <div className="inline-flex items-center gap-2">
                                                    {reviewMode && (
                                                        <button
                                                            type="button"
                                                            onClick={() => navigate(`/documentacion/revision/${primary.uuid}`)}
                                                            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer"
                                                        >
                                                            Revisar
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigate(
                                                                buildWorkspacePath(
                                                                    primary.template_code,
                                                                    primary.uuid,
                                                                    '',
                                                                    returnPath
                                                                )
                                                            )
                                                        }
                                                        className={
                                                            reviewMode
                                                                ? 'px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer'
                                                                : 'px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer'
                                                        }
                                                    >
                                                        {reviewMode ? 'Ver en editor' : readOnly ? 'Ver documento' : 'Continuar'}
                                                    </button>
                                                </div>
                                            ) : readOnly ? (
                                                <span className="text-xs text-slate-400 dark:text-zinc-500">
                                                    Solo lectura
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={creatingCode === tpl.code}
                                                    onClick={() => handleCreate(tpl)}
                                                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-50 cursor-pointer"
                                                >
                                                    {creatingCode === tpl.code ? 'Creando...' : 'Elaborar'}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
