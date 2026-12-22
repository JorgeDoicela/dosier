import React from 'react';
import type { PlanAnaliticoSectionProps } from './PlanAnaliticoGeneralSection';

export interface PlanAnaliticoEvalItem {
    id: string;
    notaLabel: string;
    tipoEvaluacion: string;
    calificacion: string;
}

const DEFAULT_EVAL_ITEMS: PlanAnaliticoEvalItem[] = [
    {
        id: 'eval-1',
        notaLabel: 'NOTA PARCIAL 1',
        tipoEvaluacion: 'ACTIVIDADES AUTÓNOMAS Y PRÁCTICO EXPERIMENTALES (FRECUENTES)',
        calificacion: '10.00',
    },
    {
        id: 'eval-2',
        notaLabel: 'NOTA PARCIAL 2',
        tipoEvaluacion: 'EVALUACIONES SUMATIVAS DE LAS UNIDADES DE ESTUDIO (PARCIAL)',
        calificacion: '10.00',
    },
    {
        id: 'eval-3',
        notaLabel: 'NOTA EXAMEN FINAL',
        tipoEvaluacion: 'EVALUACIÓN FINAL DE LA ASIGNATURA (EXAMEN)',
        calificacion: '10.00',
    },
];

export const PlanAnaliticoEvaluationSection: React.FC<PlanAnaliticoSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const headerColor = config?.headerColor || '#1e2a4a';
    const title = config?.title || '6. Evaluación';

    const items: PlanAnaliticoEvalItem[] =
        Array.isArray(formData?.MatrizEvaluacion) && formData.MatrizEvaluacion.length > 0
            ? formData.MatrizEvaluacion
            : DEFAULT_EVAL_ITEMS;

    const handleChange = (idx: number, patch: Partial<PlanAnaliticoEvalItem>) => {
        const next = items.map((item, i) => (i === idx ? { ...item, ...patch } : item));
        onUpdate('MatrizEvaluacion', next);
    };

    return (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
            <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Estructura normativa oficial de calificación sobre 10.00 puntos por componente evaluativo.
                </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full border-collapse text-left text-xs">
                    <thead>
                        <tr style={{ backgroundColor: headerColor }} className="text-white text-center">
                            <th className="w-[26%] px-3.5 py-2.5 font-semibold border-r border-slate-600/40">NOTAS</th>
                            <th className="w-[54%] px-3.5 py-2.5 font-semibold border-r border-slate-600/40">TIPO DE EVALUACIÓN</th>
                            <th className="w-[20%] px-3.5 py-2.5 font-semibold">CALIFICACIÓN</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                        {items.map((item, idx) => (
                            <tr key={item.id || idx} className="bg-white dark:bg-zinc-950">
                                <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-zinc-100 border-r border-slate-200 dark:border-zinc-800">
                                    {item.notaLabel}
                                </td>
                                <td className="px-3 py-2 border-r border-slate-200 dark:border-zinc-800">
                                    <input
                                        type="text"
                                        disabled={isDisabled}
                                        value={item.tipoEvaluacion}
                                        onChange={(e) => handleChange(idx, { tipoEvaluacion: e.target.value })}
                                        className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                                    />
                                </td>
                                <td className="px-3 py-2 text-center">
                                    <input
                                        type="text"
                                        disabled={isDisabled}
                                        value={item.calificacion}
                                        onChange={(e) => handleChange(idx, { calificacion: e.target.value })}
                                        className="w-24 text-center font-mono font-semibold text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                                    />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
