import React from 'react';
import { CoWorkEditor } from '../../../../core/cowork/components/CoWorkEditor';
import type { PlanAnaliticoSectionProps } from './PlanAnaliticoGeneralSection';

export const PlanAnaliticoObjectiveSection: React.FC<PlanAnaliticoSectionProps> = ({
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const title = config?.title || '2. Objetivo General';
    const placeholder =
        config?.placeholder ||
        'Redacte el objetivo general de la asignatura alineado al PEA y al perfil profesional...';

    return (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
            <CoWorkEditor
                name="ObjetivoGeneral"
                cowork={cowork}
                readOnly={isDisabled}
                placeholder={placeholder}
                onValueChange={(html) => onUpdate('ObjetivoGeneral', html)}
            />
        </div>
    );
};
