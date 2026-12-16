import React from 'react';
import type { PlanAnaliticoSectionProps } from './PlanAnaliticoGeneralSection';

export interface PlanAnaliticoOutcomeItem {
    id: string;
    description: string;
    level: 'Inicial' | 'Medio' | 'Alto';
}

const LEVELS: Array<'Inicial' | 'Medio' | 'Alto'> = ['Inicial', 'Medio', 'Alto'];

export const PlanAnaliticoOutcomesSection: React.FC<PlanAnaliticoSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const headerColor = config?.headerColor || '#1e2a4a';
    const title = config?.title || '3. Resultados de Aprendizaje de la Asignatura';

    const items: PlanAnaliticoOutcomeItem[] = Array.isArray(formData?.ResultadosAprendizaje)
        ? formData.ResultadosAprendizaje
        : [];

    const updateList = (next: PlanAnaliticoOutcomeItem[]) => {
        onUpdate('ResultadosAprendizaje', next);
    };

    const handleAdd = () => {
        const nextId = `RA${items.length + 1}`;
        updateList([...items, { id: nextId, description: '', level: 'Medio' }]);
    };

    const handleChange = (index: number, patch: Partial<PlanAnaliticoOutcomeItem>) => {
        const next = items.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
        updateList(next);
    };

    const handleRemove = (index: number) => {
        updateList(items.filter((_, idx) => idx !== index));
    };

    return (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
                {!isDisabled && (
                    <button
                        type="button"
                        onClick={handleAdd}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0070f3] hover:bg-[#005bb5] text-white transition-colors cursor-pointer"
                    >
                        + Agregar resultado
                    </button>
                )}
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full border-collapse text-left">
                    <thead>
                        <tr style={{ backgroundColor: headerColor }} className="text-white text-xs">
                            <th rowSpan={2} className="w-[10%] px-3 py-2 text-center font-semibold border-r border-slate-600/40">
                                ID
                            </th>
                            <th rowSpan={2} className="w-[62%] px-3 py-2 font-semibold border-r border-slate-600/40">
                                Al finalizar el curso, el/a estudiante estará en capacidad de
                            </th>
                            <th className="w-[22%] px-3 py-2 text-center font-semibold border-b border-slate-600/40">
                                Nivel de desarrollo de los resultados de aprendizaje
                            </th>
                            {!isDisabled && <th rowSpan={2} className="w-[6%] px-2 py-2 text-center font-semibold">Acción</th>}
                        </tr>
                        <tr style={{ backgroundColor: headerColor }} className="text-white text-[11px]">
                            <th className="px-3 py-1.5 text-center font-medium">Inicial / Medio / Alto</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                        {items.length === 0 ? (
                            <tr>
                                <td colSpan={isDisabled ? 3 : 4} className="px-4 py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                                    Sin resultados de aprendizaje registrados. Haz clic en "+ Agregar resultado" o sincroniza desde el PEA.
                                </td>
                            </tr>
                        ) : (
                            items.map((item, idx) => (
                                <tr key={`${item.id}-${idx}`} className="bg-white dark:bg-zinc-950">
                                    <td className="px-2.5 py-2 border-r border-slate-200 dark:border-zinc-800 align-top">
                                        <input
                                            type="text"
                                            disabled={isDisabled}
                                            value={item.id || ''}
                                            onChange={(e) => handleChange(idx, { id: e.target.value })}
                                            placeholder={`RA${idx + 1}`}
                                            className="w-full text-center font-mono text-xs font-semibold px-2 py-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:border-[#0070f3] outline-none"
                                        />
                                    </td>
                                    <td className="px-2.5 py-2 border-r border-slate-200 dark:border-zinc-800 align-top">
                                        <textarea
                                            rows={2}
                                            disabled={isDisabled}
                                            value={item.description || ''}
                                            onChange={(e) => handleChange(idx, { description: e.target.value })}
                                            placeholder="Describa la capacidad o resultado alcanzable por el estudiante..."
                                            className="w-full text-xs px-2.5 py-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:border-[#0070f3] outline-none resize-y"
                                        />
                                    </td>
                                    <td className="px-2.5 py-2 align-top">
                                        <select
                                            disabled={isDisabled}
                                            aria-label={`Nivel de desarrollo RDA ${idx + 1}`}
                                            value={item.level || 'Medio'}
                                            onChange={(e) =>
                                                handleChange(idx, { level: e.target.value as 'Inicial' | 'Medio' | 'Alto' })
                                            }
                                            className="w-full text-xs font-medium px-2.5 py-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 focus:border-[#0070f3] outline-none cursor-pointer"
                                        >
                                            {LEVELS.map((lvl) => (
                                                <option key={lvl} value={lvl}>
                                                    {lvl}
                                                </option>
                                            ))}
                                        </select>
                                    </td>
                                    {!isDisabled && (
                                        <td className="px-2 py-2 text-center align-top">
                                            <button
                                                type="button"
                                                onClick={() => handleRemove(idx)}
                                                className="px-2 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors cursor-pointer"
                                            >
                                                Quitar
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
