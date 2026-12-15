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

const getStatusVisual = (state: string): { label: string; dotClass: string; textClass: string } => {
    const normalized = (state || '').toLowerCase();
    if (normalized === 'aprobado' || normalized === 'publicado') {
        return { label: 'Aprobado', dotClass: 'bg-emerald-500', textClass: 'text-emerald-700 dark:text-emerald-400' };
    }
    if (normalized === 'observado') {
        return { label: 'Con observaciones', dotClass: 'bg-amber-500', textClass: 'text-amber-700 dark:text-amber-400' };
    }
    if (normalized === 'enrevision' || normalized === 'corregido' || normalized === 'revisadocoord' || normalized === 'revisadoacad') {
        const map: Record<string, string> = {
            enrevision: 'En revisión',
            corregido: 'Corregido',
            revisadocoord: 'Aval de carrera',
            revisadoacad: 'Aval académico',
        };
        return { label: map[normalized] || state, dotClass: 'bg-[#0070f3]', textClass: 'text-[#0070f3] dark:text-blue-400' };
    }
    if (normalized === 'borrador') {
        return { label: 'Borrador', dotClass: 'bg-slate-400', textClass: 'text-slate-600 dark:text-zinc-300' };
    }
    return { label: 'Sin iniciar', dotClass: 'bg-slate-300 dark:bg-zinc-700', textClass: 'text-slate-500 dark:text-zinc-400' };
};

export const ExpedienteAsignaturaPage: React.FC = () => {
    const { idExpediente } = useParams<{ idExpediente: string }>();
    const navigate = useNavigate();
    const { showToast } = useNotifications();

    const [portfolio, setPortfolio] = useState<ExpedientePortfolio | null>(null);
    const [loading, setLoading] = useState(true);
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

    const { singleTemplates, multipleTemplates } = useMemo(() => {
        const all = portfolio?.plantillas_disponibles || [];
        return {
            singleTemplates: all.filter((t) => (t.cardinality || 'SINGLE').toUpperCase() === 'SINGLE'),
            multipleTemplates: all.filter((t) => (t.cardinality || '').toUpperCase() === 'MULTIPLE'),
        };
    }, [portfolio]);

    const openInstance = (doc: PortfolioDocumentSummary) => {
        navigate(buildWorkspacePath(doc.template_code, doc.uuid, '', '/documentacion/mis-proyectos'));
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
                    ? `${tpl.name} creado con datos heredados desde el PEA.`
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

    const docsByCode = new Map<string, PortfolioDocumentSummary[]>();
    for (const d of portfolio.documentos) {
        const list = docsByCode.get(d.template_code) || [];
        list.push(d);
        docsByCode.set(d.template_code, list);
    }

    const totalAprobados = portfolio.documentos.filter((d) => d.workflow_state.toLowerCase() === 'aprobado').length;

    return (
        <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
            {/* Cabecera sobria y botón de retorno */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                        {portfolio.nombre_carrera || 'Carrera institucional'} · Período {portfolio.id_periodo || 'Activo'}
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

            {/* Ficha técnica clave-valor */}
            <div className="rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6">
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Código
                        </dt>
                        <dd className="text-xs font-semibold font-mono text-slate-800 dark:text-zinc-200 mt-1">
                            {portfolio.codigo_asignatura || 'N/A'}
                        </dd>
                    </div>
                    <div>
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Expediente
                        </dt>
                        <dd className="text-xs font-semibold font-mono text-slate-800 dark:text-zinc-200 mt-1">
                            #{portfolio.id_expediente}
                        </dd>
                    </div>
                    <div>
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Documentos creados
                        </dt>
                        <dd className="text-xs font-semibold font-mono text-slate-800 dark:text-zinc-200 mt-1">
                            {portfolio.documentos.length}
                        </dd>
                    </div>
                    <div>
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Aprobados
                        </dt>
                        <dd className="text-xs font-semibold font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                            {totalAprobados} / {portfolio.documentos.length || singleTemplates.length}
                        </dd>
                    </div>
                </dl>
            </div>

            {/* Instrumentos Únicos (1:1) */}
            <section className="space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Instrumentos principales de la asignatura
                </h2>
                <div className="overflow-x-auto border border-slate-200/90 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                <th className="py-3 px-4">Instrumento</th>
                                <th className="py-3 px-4">Estado</th>
                                <th className="py-3 px-4">Firmas</th>
                                <th className="py-3 px-4 text-right">Acción</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                            {singleTemplates.map((tpl) => {
                                const inst = (docsByCode.get(tpl.code) || [])[0];
                                const visual = getStatusVisual(inst?.workflow_state || '');
                                const isBusy = busyCode === tpl.code;

                                return (
                                    <tr key={tpl.code} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors">
                                        <td className="py-3.5 px-4">
                                            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                                {tpl.name}
                                            </div>
                                            {tpl.has_inheritance && tpl.source_template_code && (
                                                <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                                                    Hereda estructura desde {tpl.source_template_code}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3.5 px-4">
                                            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${visual.textClass}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${visual.dotClass}`} />
                                                <span>{visual.label}</span>
                                            </span>
                                            {inst?.has_parent_update && (
                                                <div className="mt-1 flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-400">
                                                    <span>Documento padre actualizado</span>
                                                    <button
                                                        type="button"
                                                        disabled={syncingUuid === inst.uuid}
                                                        onClick={() => handleSyncFromParent(inst)}
                                                        className="underline font-medium hover:text-amber-800 dark:hover:text-amber-300 cursor-pointer disabled:opacity-50"
                                                    >
                                                        {syncingUuid === inst.uuid ? 'Sincronizando...' : 'Sincronizar'}
                                                    </button>
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-zinc-400">
                                            {inst ? `${inst.firmas_completadas} / ${inst.firmas_requeridas}` : '—'}
                                        </td>
                                        <td className="py-3.5 px-4 text-right">
                                            {inst ? (
                                                <button
                                                    type="button"
                                                    onClick={() => openInstance(inst)}
                                                    className={
                                                        inst.workflow_state.toLowerCase() === 'observado'
                                                            ? 'px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer'
                                                            : inst.workflow_state.toLowerCase() === 'aprobado'
                                                                ? 'px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer'
                                                                : 'px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer'
                                                    }
                                                >
                                                    {inst.workflow_state.toLowerCase() === 'observado'
                                                        ? 'Corregir'
                                                        : inst.workflow_state.toLowerCase() === 'aprobado'
                                                            ? 'Ver documento'
                                                            : 'Continuar'}
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleCreateDocument(tpl)}
                                                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-50 cursor-pointer"
                                                >
                                                    {isBusy ? 'Creando...' : 'Elaborar'}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Instrumentos Múltiples (1:N) — Guías APE, Guías de Estudio, Rúbricas, etc. */}
            {multipleTemplates.length > 0 && (
                <section className="space-y-4">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Instrumentos seriados y guías prácticas
                    </h2>
                    {multipleTemplates.map((tpl) => {
                        const instances = docsByCode.get(tpl.code) || [];
                        const isBusy = busyCode === tpl.code;

                        return (
                            <div
                                key={tpl.code}
                                className="rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800">
                                    <div>
                                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                            {tpl.name}
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                                            {instances.length} instancia(s) registrada(s)
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleCreateDocument(tpl)}
                                        className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-50 cursor-pointer"
                                    >
                                        {isBusy ? 'Creando...' : `Nueva ${tpl.name}`}
                                    </button>
                                </div>

                                {instances.length === 0 ? (
                                    <div className="p-6 text-xs text-slate-500 dark:text-zinc-400">
                                        Sin registros creados aún para esta asignatura.
                                    </div>
                                ) : (
                                    <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                                        {instances.map((inst) => {
                                            const visual = getStatusVisual(inst.workflow_state);
                                            return (
                                                <div
                                                    key={inst.uuid}
                                                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors"
                                                >
                                                    <div className="space-y-0.5">
                                                        <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                                            {inst.title || `${tpl.name} #${inst.sequence_number}`}
                                                        </div>
                                                        <div className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                                                            #{inst.sequence_number} · {inst.firmas_completadas}/{inst.firmas_requeridas} firmas
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${visual.textClass}`}>
                                                            <span className={`w-1.5 h-1.5 rounded-full ${visual.dotClass}`} />
                                                            <span>{visual.label}</span>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => openInstance(inst)}
                                                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                                        >
                                                            Abrir
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </section>
            )}
        </div>
    );
};

export default ExpedienteAsignaturaPage;
