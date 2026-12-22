import React from 'react';
import { CoWorkEditor } from '../../../../core/cowork/components/CoWorkEditor';
import type { PlanAnaliticoSectionProps } from './PlanAnaliticoGeneralSection';

export const PlanAnaliticoResourcesSection: React.FC<PlanAnaliticoSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const title = config?.title || '5. Recursos Didácticos / Informatización del Aprendizaje';

    const adaptacion: 'aplica' | 'no_aplica' =
        (formData?.AdaptacionCurricular || config?.adaptacionCurricular || 'no_aplica') === 'aplica'
            ? 'aplica'
            : 'no_aplica';

    const handleSelectAdaptacion = (val: 'aplica' | 'no_aplica') => {
        if (isDisabled) return;
        onUpdate('AdaptacionCurricular', val);
        onUpdate('AdaptacionAplicaX', val === 'aplica' ? 'X' : '');
        onUpdate('AdaptacionNoAplicaX', val === 'no_aplica' ? 'X' : '');
    };

    return (
        <div className="space-y-5">
            {/* Adaptación Curricular (Aplica / No aplica) */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            Adaptación Curricular
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            Indique si la asignatura contempla adaptación curricular para estudiantes con necesidades educativas específicas.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleSelectAdaptacion('aplica')}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                adaptacion === 'aplica'
                                    ? 'bg-[#0070f3] text-white border-[#0070f3]'
                                    : 'bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-[#0070f3]'
                            }`}
                        >
                            Aplica
                        </button>
                        <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleSelectAdaptacion('no_aplica')}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                adaptacion === 'no_aplica'
                                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-slate-900 dark:border-zinc-100'
                                    : 'bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-slate-400'
                            }`}
                        >
                            No aplica
                        </button>
                    </div>
                </div>

                {adaptacion === 'aplica' && (
                    <div className="pt-2">
                        <label
                            htmlFor="plan-analitico-adaptacion-detalle"
                            className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5"
                        >
                            Detalle de la adaptación curricular aplicada
                        </label>
                        <textarea
                            id="plan-analitico-adaptacion-detalle"
                            rows={3}
                            disabled={isDisabled}
                            value={formData?.AdaptacionDetalle || ''}
                            onChange={(e) => onUpdate('AdaptacionDetalle', e.target.value)}
                            placeholder="Especifique estrategias, tiempos o recursos diferenciados..."
                            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3] resize-y"
                        />
                    </div>
                )}
            </div>

            {/* Recursos Didácticos / Informatización del Aprendizaje */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
                <CoWorkEditor
                    name="RecursosDidacticos"
                    cowork={cowork}
                    readOnly={isDisabled}
                    placeholder="Detalle los recursos didácticos, plataformas virtuales, laboratorios y software utilizados..."
                    onValueChange={(html) => onUpdate('RecursosDidacticos', html)}
                />
            </div>
        </div>
    );
};
