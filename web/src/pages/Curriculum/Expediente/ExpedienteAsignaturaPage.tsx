import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    documentPortfolioService,
    type ExpedientePortfolio,
    type PortfolioDocumentSummary,
    type TemplateCatalogItem,
} from '../../../services/documentPortfolioService';
import { buildWorkspacePath } from '../../../core/documents/templateUrl';
import { useNotifications } from '../../../api/NotificationsContext';
import {
    getTemplateSummaryState,
    sortExpedienteTemplates,
} from './expedienteUtils';
import { ExpedienteRail } from './components/ExpedienteRail';
import { ExpedienteDetailFolio } from './components/ExpedienteDetailFolio';

export const ExpedienteAsignaturaPage: React.FC = () => {
    const { idExpediente } = useParams<{ idExpediente: string }>();
    const navigate = useNavigate();
    const { showToast } = useNotifications();

    const [portfolio, setPortfolio] = useState<ExpedientePortfolio | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedCode, setSelectedCode] = useState<string>('');
    const [busyCode, setBusyCode] = useState<string | null>(null);
    const [syncingUuid, setSyncingUuid] = useState<string | null>(null);

    const parsedId = Number(idExpediente);

    const loadPortfolio = useCallback(async () => {
        if (!parsedId || Number.isNaN(parsedId)) {
            setLoading(false);
            return;
        }
        try {
            setLoading(true);
            const data = await documentPortfolioService.getExpedientePortfolio(parsedId);
            setPortfolio(data);
            const sorted = sortExpedienteTemplates(data.plantillas_disponibles || []);
            if (sorted.length > 0) {
                const byCode = new Map<string, PortfolioDocumentSummary[]>();
                for (const d of data.documentos || []) {
                    const list = byCode.get(d.template_code) || [];
                    list.push(d);
                    byCode.set(d.template_code, list);
                }
                setSelectedCode((prev) => {
                    if (prev && sorted.some((t) => t.code === prev)) return prev;
                    const firstObserved = sorted.find((t) =>
                        getTemplateSummaryState(t, byCode.get(t.code) || []).isObserved
                    );
                    return firstObserved?.code || sorted[0].code;
                });
            }
        } catch {
            showToast({
                title: 'Error al cargar expediente',
                body: 'No se pudo obtener el portafolio documental de la asignatura.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    }, [parsedId, showToast]);

    useEffect(() => {
        loadPortfolio();
    }, [loadPortfolio]);

    const { orderedTemplates, templateNameByCode, docsByCode } = useMemo(() => {
        const all = portfolio?.plantillas_disponibles || [];
        const sorted = sortExpedienteTemplates(all);
        const nameMap = new Map<string, string>();
        for (const t of all) {
            nameMap.set(t.code, t.name);
        }
        const byCode = new Map<string, PortfolioDocumentSummary[]>();
        for (const d of portfolio?.documentos || []) {
            const list = byCode.get(d.template_code) || [];
            list.push(d);
            byCode.set(d.template_code, list);
        }
        return {
            orderedTemplates: sorted,
            templateNameByCode: nameMap,
            docsByCode: byCode,
        };
    }, [portfolio]);

    const openInstance = (doc: PortfolioDocumentSummary) => {
        navigate(
            buildWorkspacePath(
                doc.template_code,
                doc.uuid,
                `?expediente=${parsedId}`,
                '/documentacion/mis-proyectos'
            )
        );
    };

    const handleCreateDocument = async (tpl: TemplateCatalogItem) => {
        if (!portfolio) return;
        try {
            setBusyCode(tpl.code);
            const res = await documentPortfolioService.createPortfolioInstance({
                template_code: tpl.code,
                id_expediente: portfolio.id_expediente,
                id_periodo: portfolio.id_periodo,
                id_carrera: portfolio.id_carrera,
                id_asignatura: portfolio.id_asignatura,
                id_asignacion: portfolio.id_asignacion,
                inherit_from_parent: tpl.has_inheritance,
            });
            if (!res.success || !res.document) {
                showToast({
                    title: 'No se pudo crear el documento',
                    body: res.error || 'Verifica si ya existe una instancia activa.',
                    type: 'warning',
                });
                return;
            }
            showToast({
                title: 'Documento creado',
                body: res.inherited_from_parent
                    ? `${tpl.name} creado con datos heredados desde el documento base.`
                    : `${tpl.name} creado correctamente.`,
                type: 'success',
            });
            await loadPortfolio();
            openInstance(res.document);
        } catch {
            showToast({
                title: 'Error al crear documento',
                body: 'No se pudo inicializar el instrumento en el servidor.',
                type: 'error',
            });
        } finally {
            setBusyCode(null);
        }
    };

    const handleSyncFromParent = async (doc: PortfolioDocumentSummary) => {
        try {
            setSyncingUuid(doc.uuid);
            const res = await documentPortfolioService.syncFromParent(doc.uuid, false);
            if (res.success) {
                showToast({
                    title: 'Sincronización completada',
                    body: `Se actualizaron ${res.fields_synced} campo(s) desde el documento padre.`,
                    type: 'success',
                });
                await loadPortfolio();
            } else {
                showToast({
                    title: 'Sincronización no aplicada',
                    body: res.error || 'No se encontraron cambios pendientes.',
                    type: 'warning',
                });
            }
        } catch {
            showToast({
                title: 'Error al sincronizar',
                body: 'No se pudo sincronizar los datos desde el documento padre.',
                type: 'error',
            });
        } finally {
            setSyncingUuid(null);
        }
    };

    if (loading) {
        return (
            <div className="p-6 md:p-8 max-w-6xl mx-auto">
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-8 text-xs text-slate-500 dark:text-zinc-400">
                    Cargando expediente de asignatura...
                </div>
            </div>
        );
    }

    if (!portfolio) {
        return (
            <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-8 space-y-4">
                    <h1 className="text-lg font-bold text-slate-900 dark:text-white">Expediente no encontrado</h1>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                        No se encontró un expediente curricular activo para el identificador solicitado.
                    </p>
                    <button
                        type="button"
                        onClick={() => navigate('/documentacion/mis-proyectos')}
                        className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                        Volver a Portafolio Docente
                    </button>
                </div>
            </div>
        );
    }

    const activeIndex = Math.max(
        0,
        orderedTemplates.findIndex((t) => t.code === selectedCode)
    );
    const activeTemplate = orderedTemplates[activeIndex];
    const totalAprobados = orderedTemplates.filter((tpl) =>
        getTemplateSummaryState(tpl, docsByCode.get(tpl.code) || []).isApproved
    ).length;

    return (
        <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
            {/* Cabecera sobria y retorno */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                        {[
                            portfolio.nombre_carrera || 'Carrera institucional',
                            `Período ${portfolio.id_periodo || 'Activo'}`,
                            portfolio.codigo_asignatura || null,
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                    <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {portfolio.nombre_asignatura || `Asignatura #${portfolio.id_asignatura}`}
                    </h1>
                </div>

                <button
                    type="button"
                    onClick={() => navigate('/documentacion/mis-proyectos')}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                    Volver a Portafolio Docente
                </button>
            </div>

            {/* Folio Unificado con Riel Conectado */}
            <div className="p-6 rounded-xl bg-white dark:bg-zinc-950 border border-slate-200/90 dark:border-zinc-800 space-y-6">
                {/* Encabezado Interno del Folio */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-zinc-800">
                    <div className="space-y-1">
                        <span className="text-xs font-mono text-slate-500 dark:text-zinc-400 block">
                            {orderedTemplates.length > 0
                                ? `Documento ${activeIndex + 1} de ${orderedTemplates.length}`
                                : 'Expediente del período'}
                        </span>
                        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                            Documentación requerida de la asignatura
                        </h2>
                    </div>

                    <div className="flex items-center gap-5 text-xs">
                        <div>
                            <span className="text-slate-500 dark:text-zinc-400">Creados: </span>
                            <strong className="font-mono font-semibold text-slate-800 dark:text-zinc-200">
                                {portfolio.documentos.length}
                            </strong>
                        </div>
                        <div>
                            <span className="text-slate-500 dark:text-zinc-400">Aprobados: </span>
                            <strong className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                {totalAprobados} / {orderedTemplates.length}
                            </strong>
                        </div>
                    </div>
                </div>

                {orderedTemplates.length === 0 || !activeTemplate ? (
                    <div className="py-10 text-center text-xs text-slate-500 dark:text-zinc-400 rounded-lg border border-dashed border-slate-200 dark:border-zinc-800">
                        No hay instrumentos configurados para esta asignatura en el período actual.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                        <ExpedienteRail
                            templates={orderedTemplates}
                            docsByCode={docsByCode}
                            selectedCode={activeTemplate.code}
                            onSelect={setSelectedCode}
                        />

                        <ExpedienteDetailFolio
                            template={activeTemplate}
                            stepIndex={activeIndex}
                            totalSteps={orderedTemplates.length}
                            instances={docsByCode.get(activeTemplate.code) || []}
                            parentName={
                                activeTemplate.source_template_code
                                    ? templateNameByCode.get(activeTemplate.source_template_code)
                                    : undefined
                            }
                            busyCode={busyCode}
                            syncingUuid={syncingUuid}
                            onCreateDocument={handleCreateDocument}
                            onOpenInstance={openInstance}
                            onSyncFromParent={handleSyncFromParent}
                            onSelectStep={(nextIdx) => {
                                const target = orderedTemplates[nextIdx];
                                if (target) setSelectedCode(target.code);
                            }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default ExpedienteAsignaturaPage;
