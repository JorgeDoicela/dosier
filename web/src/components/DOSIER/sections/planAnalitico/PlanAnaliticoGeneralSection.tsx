import React from 'react';
import { CoWorkField } from '../../../../core/cowork/components/CoWorkField';
import type { CoWorkHandle } from '../../../../core/cowork/types';

export interface PlanAnaliticoSectionProps {
    formData: any;
    cowork: CoWorkHandle;
    onUpdate: (field: string, value: any, meta?: { source?: 'local' | 'remote' }) => void;
    readOnly?: boolean;
    config?: any;
}

const inputCls =
    'w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 focus:border-[#0070f3] rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100 outline-none transition-colors';

const labelCellCls =
    'w-[22%] px-3 py-2.5 bg-zinc-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-700 dark:text-zinc-200 align-middle';

const valueCellCls =
    'w-[28%] px-2.5 py-2 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 align-middle';

export const PlanAnaliticoGeneralSection: React.FC<PlanAnaliticoSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const headerText = config?.headerText || 'Información General';
    const headerColor = config?.headerColor || '#1e2a4a';
    const asignatura = formData?.NombreAsignatura || formData?.nombre_asignatura || 'NOMBRE DE LA ASIGNATURA';

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
                <div className="border-b border-slate-200 dark:border-zinc-800 pb-3">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                        Plan Analítico de la Asignatura
                    </p>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5 uppercase">
                        {asignatura}
                    </h2>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                        <thead>
                            <tr style={{ backgroundColor: headerColor }} className="text-white">
                                <th colSpan={4} className="px-3.5 py-2.5 text-xs font-semibold tracking-wide">
                                    {headerText}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td className={labelCellCls}>Código de Carrera:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="CodigoCarrera"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Ej. 650613B01"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('CodigoCarrera', v)}
                                    />
                                </td>
                                <td className={labelCellCls}>Asignatura:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="NombreAsignatura"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Nombre de la asignatura"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('NombreAsignatura', v)}
                                    />
                                </td>
                            </tr>
                            <tr>
                                <td className={labelCellCls}>Carrera</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="Carrera"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Nombre de la carrera"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('Carrera', v)}
                                    />
                                </td>
                                <td className={labelCellCls}>Periodo Académico:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="PeriodoAcademico"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Ej. ABRIL - SEPTIEMBRE 2026"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('PeriodoAcademico', v)}
                                    />
                                </td>
                            </tr>
                            <tr>
                                <td className={labelCellCls}>Modalidad:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="Modalidad"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Presencial / Híbrida / En Línea"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('Modalidad', v)}
                                    />
                                </td>
                                <td className={labelCellCls}>Nivel:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="Nivel"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Ej. Tercer Nivel"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('Nivel', v)}
                                    />
                                </td>
                            </tr>
                            <tr>
                                <td className={labelCellCls}>Créditos:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="Creditos"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Ej. 3"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('Creditos', v)}
                                    />
                                </td>
                                <td className={labelCellCls}>Profesor Responsable de la Asignatura:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="ProfesorResponsable"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Nombre del docente titular"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('ProfesorResponsable', v)}
                                    />
                                </td>
                            </tr>
                            <tr>
                                <td className={labelCellCls}>Horario de tutoría académica:</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="HorarioTutoria"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="Ej. Martes y Jueves 14:00 - 16:00"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('HorarioTutoria', v)}
                                    />
                                </td>
                                <td className={labelCellCls}>E-mail del docente</td>
                                <td className={valueCellCls}>
                                    <CoWorkField
                                        name="EmailDocente"
                                        cowork={cowork}
                                        type="text"
                                        readOnly={isDisabled}
                                        placeholder="docente@istpet.edu.ec"
                                        className={inputCls}
                                        onValueChange={(v) => onUpdate('EmailDocente', v)}
                                    />
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};
