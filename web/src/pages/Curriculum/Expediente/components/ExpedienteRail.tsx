import React from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type {
    PortfolioDocumentSummary,
    TemplateCatalogItem,
} from '../../../../services/documentPortfolioService';
import {
    cleanTemplateTitle,
    getTemplateSummaryState,
    isMultipleTemplate,
} from '../expedienteUtils';

interface ExpedienteRailProps {
    templates: TemplateCatalogItem[];
    docsByCode: Map<string, PortfolioDocumentSummary[]>;
    selectedCode: string;
    onSelect: (code: string) => void;
}

export const ExpedienteRail: React.FC<ExpedienteRailProps> = ({
    templates,
    docsByCode,
    selectedCode,
    onSelect,
}) => {
    return (
        <div className="lg:col-span-4 relative">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-3 px-2 font-semibold">
                Documentos del período
            </span>

            {/* Línea vertical continua */}
            {templates.length > 1 && (
                <div className="absolute left-[26px] top-[38px] bottom-[28px] w-[2px] bg-slate-200 dark:bg-zinc-800" />
            )}

            <div className="flex flex-col gap-2 relative z-10">
                {templates.map((tpl, idx) => {
                    const isSelected = tpl.code === selectedCode;
                    const instances = docsByCode.get(tpl.code) || [];
                    const summary = getTemplateSummaryState(tpl, instances);
                    const isMultiple = isMultipleTemplate(tpl);
                    const stepNumber = String(idx + 1).padStart(2, '0');
                    const hasPendingSync = instances.some((d) => d.has_parent_update);

                    const nodeClasses = summary.isApproved
                        ? isSelected
                            ? 'bg-emerald-500 text-white ring-4 ring-emerald-100 dark:ring-emerald-950 shadow-xs'
                            : 'bg-emerald-500 text-white'
                        : isSelected
                            ? 'bg-[#0070f3] text-white ring-4 ring-blue-100 dark:ring-blue-950 shadow-xs'
                            : summary.isObserved
                                ? 'bg-white dark:bg-zinc-900 border-2 border-amber-500 text-amber-600 dark:text-amber-400'
                                : summary.isInProgress
                                    ? 'bg-white dark:bg-zinc-900 border-2 border-[#0070f3] text-[#0070f3] dark:text-blue-400'
                                    : 'bg-white dark:bg-zinc-900 border-2 border-slate-300 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 group-hover:border-slate-400 dark:group-hover:border-zinc-500';

                    return (
                        <button
                            key={tpl.code}
                            type="button"
                            onClick={() => onSelect(tpl.code)}
                            className={`w-full text-left p-2.5 rounded-lg transition-all flex items-start gap-3 cursor-pointer group outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0070f3] ${
                                isSelected
                                    ? 'bg-blue-50/70 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-900 shadow-xs'
                                    : 'bg-transparent hover:bg-slate-50 dark:hover:bg-zinc-800/70 border border-transparent'
                            }`}
                        >
                            <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-mono font-bold transition-all ${nodeClasses}`}
                            >
                                {summary.isApproved ? (
                                    <Check size={14} className="stroke-[3]" />
                                ) : (
                                    stepNumber
                                )}
                            </div>

                            <div className="flex-1 min-w-0 pt-0.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span
                                        className={`text-[10px] font-mono uppercase tracking-wider font-semibold ${
                                            isSelected
                                                ? 'text-[#0070f3] dark:text-blue-400'
                                                : 'text-slate-400 dark:text-zinc-500'
                                        }`}
                                    >
                                        {tpl.code === 'PEA_OFICIAL'
                                            ? 'Documento base'
                                            : isMultiple
                                                ? `Seriado · ${stepNumber}`
                                                : `Documento ${stepNumber}`}
                                    </span>
                                    <ChevronRight
                                        size={14}
                                        className={`shrink-0 transition-transform ${
                                            isSelected
                                                ? 'text-[#0070f3] dark:text-blue-400 opacity-100 translate-x-0.5'
                                                : 'opacity-0 group-hover:opacity-40'
                                        }`}
                                    />
                                </div>

                                <p
                                    className={`text-xs leading-snug line-clamp-2 font-semibold mt-0.5 ${
                                        isSelected
                                            ? 'text-slate-900 dark:text-white'
                                            : 'text-slate-700 dark:text-zinc-300'
                                    }`}
                                >
                                    {cleanTemplateTitle(tpl.name)}
                                </p>

                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${summary.dotClass}`} />
                                    <span className={`text-[11px] truncate ${summary.textClass}`}>
                                        {summary.subtitle}
                                    </span>
                                    {hasPendingSync && (
                                        <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                                            · Actualizable
                                        </span>
                                    )}
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
