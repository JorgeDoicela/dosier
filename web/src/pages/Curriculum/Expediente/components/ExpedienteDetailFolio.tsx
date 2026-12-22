import React from 'react';
import type {
    PortfolioDocumentSummary,
    TemplateCatalogItem,
} from '../../../../services/documentPortfolioService';
import {
    cleanTemplateTitle,
    getDefaultTemplateDescription,
    getStatusVisual,
    getTemplateSummaryState,
    isMultipleTemplate,
} from '../expedienteUtils';

interface ExpedienteDetailFolioProps {
    template: TemplateCatalogItem;
    stepIndex: number;
    totalSteps: number;
    instances: PortfolioDocumentSummary[];
    parentName?: string;
    busyCode: string | null;
    syncingUuid: string | null;
    readOnly?: boolean;
    reviewMode?: boolean;
    onCreateDocument: (tpl: TemplateCatalogItem) => void;
    onOpenInstance: (doc: PortfolioDocumentSummary) => void;
    onReviewInstance?: (doc: PortfolioDocumentSummary) => void;
    onManageColaboradores?: (doc: PortfolioDocumentSummary, displayTitle: string) => void;
    onSyncFromParent: (doc: PortfolioDocumentSummary) => void;
    onSelectStep: (nextIndex: number) => void;
}

export const ExpedienteDetailFolio: React.FC<ExpedienteDetailFolioProps> = ({
    template,
    stepIndex,
    totalSteps,
    instances,
    parentName,
    busyCode,
    syncingUuid,
    readOnly = false,
    reviewMode = false,
    onCreateDocument,
    onOpenInstance,
    onReviewInstance,
    onManageColaboradores,
    onSyncFromParent,
    onSelectStep,
}) => {
    const isMultiple = isMultipleTemplate(template);
    const allowsCollaboration = template.allows_collaboration !== false;
    const singleInst = !isMultiple ? instances[0] : undefined;
    const summary = getTemplateSummaryState(template, instances);
    const isBusy = busyCode === template.code;
    const stepLabel = String(stepIndex + 1).padStart(2, '0');
    const displayTitle = cleanTemplateTitle(template.name);
    const displayParentName = parentName ? cleanTemplateTitle(parentName) : undefined;
    const description = getDefaultTemplateDescription(template, displayParentName);

    const formatColaboracionSummary = (doc: PortfolioDocumentSummary) => {
        const activos = doc.colaboradores_activos ?? 0;
        const pendientes = doc.colaboradores_pendientes ?? 0;
        if (activos === 0 && pendientes === 0) return 'Solo titular';
        const parts: string[] = [];
        if (activos > 0) parts.push(`${activos} ${activos === 1 ? 'activo' : 'activos'}`);
        if (pendientes > 0) parts.push(`${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`);
        return parts.join(' · ');
    };

    const renderPrimaryAction = () => {
        if (isMultiple) {
            if (readOnly) return null;
            return (
                <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onCreateDocument(template)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-colors shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
                >
                    {isBusy ? 'Creando...' : `Nueva ${displayTitle}`}
                </button>
            );
        }

        if (singleInst) {
            const stateLower = singleInst.workflow_state.toLowerCase();
            const isObserved = stateLower === 'observado';
            const isApproved = stateLower === 'aprobado' || stateLower === 'publicado';
            const viewOnly = readOnly || isApproved;

            const totalColabs = (singleInst.colaboradores_activos ?? 0) + (singleInst.colaboradores_pendientes ?? 0);

            if (reviewMode && onReviewInstance) {
                return (
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => onOpenInstance(singleInst)}
                            className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                        >
                            Ver en editor
                        </button>
                        <button
                            type="button"
                            onClick={() => onReviewInstance(singleInst)}
                            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-colors shadow-xs cursor-pointer shrink-0"
                        >
                            {isApproved ? 'Ver dictamen' : 'Revisar documento'}
                        </button>
                    </div>
                );
            }

            return (
                <div className="flex items-center gap-2 shrink-0">
                    {!readOnly && allowsCollaboration && onManageColaboradores && (
                        <button
                            type="button"
                            onClick={() => onManageColaboradores(singleInst, displayTitle)}
                            className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                        >
                            {totalColabs > 0 ? `Colaboradores (${totalColabs})` : 'Colaboradores'}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => onOpenInstance(singleInst)}
                        className={
                            viewOnly
                                ? 'px-4 py-2 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0'
                                : isObserved
                                    ? 'px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors shadow-xs cursor-pointer shrink-0'
                                    : 'px-4 py-2 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-colors shadow-xs cursor-pointer shrink-0'
                        }
                    >
                        {readOnly ? 'Ver documento' : isObserved ? 'Corregir' : isApproved ? 'Ver documento' : 'Continuar'}
                    </button>
                </div>
            );
        }

        if (readOnly) {
            return (
                <span className="text-xs text-slate-400 dark:text-zinc-500 shrink-0">
                    Sin registro en este período
                </span>
            );
        }

        return (
            <button
                type="button"
                disabled={isBusy}
                onClick={() => onCreateDocument(template)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-colors shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
            >
                {isBusy ? 'Creando...' : 'Elaborar'}
            </button>
        );
    };

    return (
        <div className="lg:col-span-8 p-6 rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 space-y-6">
            {/* Cabecera del Folio */}
            <div className="pb-4 border-b border-slate-100 dark:border-zinc-800 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#0070f3] dark:text-blue-400 block">
                        {template.code === 'PEA_OFICIAL'
                            ? `Documento ${stepLabel} · Base curricular`
                            : isMultiple
                                ? `Documento ${stepLabel} · Múltiples entregas`
                                : `Documento ${stepLabel} · Único del período`}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                        {displayTitle}
                    </h3>
                </div>

                <span className={`inline-flex items-center gap-1.5 text-xs font-medium pt-1 ${summary.textClass}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${summary.dotClass}`} />
                    <span>{summary.label}</span>
                </span>
            </div>

            {/* Descripción */}
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                {description}
            </p>

            {/* Especificación Clave-Valor (solo datos accionables) */}
            <dl className="border-t border-b border-slate-100 dark:border-zinc-800 py-3.5 space-y-2.5 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                    <dt className="font-mono text-slate-400 dark:text-zinc-500 uppercase tracking-wider text-[11px] shrink-0 w-36">
                        Firmas
                    </dt>
                    <dd className="font-mono text-slate-700 dark:text-zinc-300 flex-1">
                        {singleInst
                            ? `${singleInst.firmas_completadas} / ${singleInst.firmas_requeridas} completadas`
                            : isMultiple
                                ? `${instances.length} entrega(s) registrada(s)`
                                : template.requires_signature
                                    ? 'Pendiente de elaboración'
                                    : 'No requiere firma digital'}
                    </dd>
                </div>

                {singleInst && allowsCollaboration && (
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <dt className="font-mono text-slate-400 dark:text-zinc-500 uppercase tracking-wider text-[11px] shrink-0 w-36">
                            Colaboración
                        </dt>
                        <dd className="text-slate-700 dark:text-zinc-300 flex-1">
                            {formatColaboracionSummary(singleInst)}
                        </dd>
                    </div>
                )}

                {template.has_inheritance && template.source_template_code && (
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <dt className="font-mono text-slate-400 dark:text-zinc-500 uppercase tracking-wider text-[11px] shrink-0 w-36">
                            Dependencia
                        </dt>
                        <dd className="text-slate-700 dark:text-zinc-300 flex-1 space-y-1.5">
                            <div>
                                Hereda datos desde{' '}
                                <strong className="font-semibold text-slate-900 dark:text-zinc-100">
                                    {displayParentName || 'el documento base'}
                                </strong>
                            </div>
                            {singleInst?.has_parent_update && (
                                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                                    <span>Documento padre actualizado</span>
                                    <button
                                        type="button"
                                        disabled={syncingUuid === singleInst.uuid}
                                        onClick={() => onSyncFromParent(singleInst)}
                                        className="underline font-semibold hover:text-amber-800 dark:hover:text-amber-300 cursor-pointer disabled:opacity-50"
                                    >
                                        {syncingUuid === singleInst.uuid ? 'Sincronizando...' : 'Sincronizar'}
                                    </button>
                                </div>
                            )}
                        </dd>
                    </div>
                )}
            </dl>

            {/* Instancias registradas para documentos 1:N */}
            {isMultiple && (
                <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        Entregas registradas
                    </h4>
                    {instances.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 dark:border-zinc-800 p-4 text-xs text-slate-500 dark:text-zinc-400">
                            Sin registros creados aún para esta asignatura.
                        </div>
                    ) : (
                        <div className="rounded-xl border border-slate-200/90 dark:border-zinc-800 divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden">
                            {instances.map((inst) => {
                                const instVisual = getStatusVisual(inst.workflow_state);
                                return (
                                    <div
                                        key={inst.uuid}
                                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors"
                                    >
                                        <div className="space-y-0.5 min-w-0">
                                            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                                                {inst.title || `${template.name} #${inst.sequence_number}`}
                                            </div>
                                            <div className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                                                #{inst.sequence_number} · {inst.firmas_completadas}/{inst.firmas_requeridas} firmas
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3 shrink-0">
                                            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${instVisual.textClass}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${instVisual.dotClass}`} />
                                                <span>{instVisual.label}</span>
                                            </span>
                                            {inst.has_parent_update && (
                                                <button
                                                    type="button"
                                                    disabled={syncingUuid === inst.uuid}
                                                    onClick={() => onSyncFromParent(inst)}
                                                    className="text-xs font-medium text-amber-700 dark:text-amber-400 underline cursor-pointer disabled:opacity-50"
                                                >
                                                    {syncingUuid === inst.uuid ? 'Sincronizando...' : 'Sincronizar'}
                                                </button>
                                            )}
                                            {!readOnly && allowsCollaboration && onManageColaboradores && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onManageColaboradores(
                                                            inst,
                                                            inst.title || `${displayTitle} #${inst.sequence_number}`
                                                        )
                                                    }
                                                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                                >
                                                    {(inst.colaboradores_activos ?? 0) + (inst.colaboradores_pendientes ?? 0) > 0
                                                        ? `Colaboradores (${(inst.colaboradores_activos ?? 0) + (inst.colaboradores_pendientes ?? 0)})`
                                                        : 'Colaboradores'}
                                                </button>
                                            )}
                                            {reviewMode && onReviewInstance && (
                                                <button
                                                    type="button"
                                                    onClick={() => onReviewInstance(inst)}
                                                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer"
                                                >
                                                    Revisar
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => onOpenInstance(inst)}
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
            )}

            {/* Pie de Acción y Navegación */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                        Documento {stepIndex + 1} de {totalSteps}
                    </span>
                    {totalSteps > 1 && (
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                disabled={stepIndex === 0}
                                onClick={() => onSelectStep(stepIndex - 1)}
                                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-40 cursor-pointer transition-colors"
                            >
                                Anterior
                            </button>
                            <button
                                type="button"
                                disabled={stepIndex >= totalSteps - 1}
                                onClick={() => onSelectStep(stepIndex + 1)}
                                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-40 cursor-pointer transition-colors"
                            >
                                Siguiente
                            </button>
                        </div>
                    )}
                </div>

                {renderPrimaryAction()}
            </div>
        </div>
    );
};
