import React from 'react';
import { CoWorkField } from '../../../../core/cowork/components/CoWorkField';
import type { PlanAnaliticoSectionProps } from './PlanAnaliticoGeneralSection';

const inputCls =
    'w-full text-center text-xs px-2 py-1.5 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]';

export const PlanAnaliticoSignaturesSection: React.FC<PlanAnaliticoSectionProps> = ({
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const headerColor = config?.headerColor || '#1e2a4a';
    const title = config?.title || '7. Firmas de Responsabilidad';

    const signatories =
        Array.isArray(config?.signatories) && config.signatories.length === 3
            ? config.signatories
            : [
                  { header: 'ELABORADO', cargo: 'Docente' },
                  { header: 'REVISADO', cargo: 'Coordinador de Carrera' },
                  { header: 'APROBADO', cargo: 'Coordinador Académico' },
              ];

    return (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
            <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Flujo oficial de validación y legalización a 3 niveles (Docente, Coordinador de Carrera y Coordinador Académico).
                </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full border-collapse text-left text-xs">
                    <thead>
                        <tr style={{ backgroundColor: headerColor }} className="text-white text-center">
                            <th className="w-[18%] px-3 py-2.5 font-semibold border-r border-slate-600/40">DESCRIPCIÓN</th>
                            <th className="w-[27%] px-3 py-2.5 font-semibold border-r border-slate-600/40">{signatories[0].header}</th>
                            <th className="w-[27%] px-3 py-2.5 font-semibold border-r border-slate-600/40">{signatories[1].header}</th>
                            <th className="w-[28%] px-3 py-2.5 font-semibold">{signatories[2].header}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                        <tr className="bg-white dark:bg-zinc-950">
                            <td className="px-3 py-6 font-semibold bg-zinc-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-r border-slate-200 dark:border-zinc-800">
                                FIRMA
                            </td>
                            <td className="px-3 py-6 text-center text-[11px] text-slate-400 dark:text-zinc-500 border-r border-slate-200 dark:border-zinc-800">
                                Sello digital al emitir
                            </td>
                            <td className="px-3 py-6 text-center text-[11px] text-slate-400 dark:text-zinc-500 border-r border-slate-200 dark:border-zinc-800">
                                Sello digital al revisar
                            </td>
                            <td className="px-3 py-6 text-center text-[11px] text-slate-400 dark:text-zinc-500">
                                Sello digital al aprobar
                            </td>
                        </tr>
                        <tr className="bg-white dark:bg-zinc-950">
                            <td className="px-3 py-2.5 font-semibold bg-zinc-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-r border-slate-200 dark:border-zinc-800">
                                NOMBRE
                            </td>
                            <td className="px-2.5 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <CoWorkField
                                    name="FirmaElaboradoDocente"
                                    cowork={cowork}
                                    type="text"
                                    readOnly={isDisabled}
                                    placeholder="Nombre del docente"
                                    className={inputCls}
                                    onValueChange={(v) => onUpdate('FirmaElaboradoDocente', v)}
                                />
                            </td>
                            <td className="px-2.5 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <CoWorkField
                                    name="FirmaRevisadoCoord"
                                    cowork={cowork}
                                    type="text"
                                    readOnly={isDisabled}
                                    placeholder="Nombre del Coordinador de Carrera"
                                    className={inputCls}
                                    onValueChange={(v) => onUpdate('FirmaRevisadoCoord', v)}
                                />
                            </td>
                            <td className="px-2.5 py-2">
                                <CoWorkField
                                    name="FirmaAprobadoAcad"
                                    cowork={cowork}
                                    type="text"
                                    readOnly={isDisabled}
                                    placeholder="Nombre del Coordinador Académico"
                                    className={inputCls}
                                    onValueChange={(v) => onUpdate('FirmaAprobadoAcad', v)}
                                />
                            </td>
                        </tr>
                        <tr className="bg-white dark:bg-zinc-950">
                            <td className="px-3 py-2.5 font-semibold bg-zinc-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-r border-slate-200 dark:border-zinc-800">
                                CARGO
                            </td>
                            <td className="px-3 py-2.5 text-center text-slate-700 dark:text-zinc-300 border-r border-slate-200 dark:border-zinc-800">
                                {signatories[0].cargo}
                            </td>
                            <td className="px-3 py-2.5 text-center text-slate-700 dark:text-zinc-300 border-r border-slate-200 dark:border-zinc-800">
                                {signatories[1].cargo}
                            </td>
                            <td className="px-3 py-2.5 text-center text-slate-700 dark:text-zinc-300">
                                {signatories[2].cargo}
                            </td>
                        </tr>
                        <tr className="bg-white dark:bg-zinc-950">
                            <td className="px-3 py-2.5 font-semibold bg-zinc-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-r border-slate-200 dark:border-zinc-800">
                                FECHA
                            </td>
                            <td className="px-2.5 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <CoWorkField
                                    name="FirmaElaboradoFecha"
                                    cowork={cowork}
                                    type="text"
                                    readOnly={isDisabled}
                                    placeholder="YYYY-MM-DD"
                                    className={inputCls}
                                    onValueChange={(v) => onUpdate('FirmaElaboradoFecha', v)}
                                />
                            </td>
                            <td className="px-2.5 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <CoWorkField
                                    name="FirmaRevisadoFecha"
                                    cowork={cowork}
                                    type="text"
                                    readOnly={isDisabled}
                                    placeholder="YYYY-MM-DD"
                                    className={inputCls}
                                    onValueChange={(v) => onUpdate('FirmaRevisadoFecha', v)}
                                />
                            </td>
                            <td className="px-2.5 py-2">
                                <CoWorkField
                                    name="FirmaAprobadoFecha"
                                    cowork={cowork}
                                    type="text"
                                    readOnly={isDisabled}
                                    placeholder="YYYY-MM-DD"
                                    className={inputCls}
                                    onValueChange={(v) => onUpdate('FirmaAprobadoFecha', v)}
                                />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    );
};
