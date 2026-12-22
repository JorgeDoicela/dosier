import React from 'react';
import type { PlanAnaliticoSectionProps } from './PlanAnaliticoGeneralSection';
import type { PlanAnaliticoOutcomeItem } from './PlanAnaliticoOutcomesSection';

export interface PlanAnaliticoMatrixRow {
    id: string;
    tema: string;
    semana: string;
    docencia: string;
    practico: string;
    autonomo: string;
    rdaId: string;
    calificacion: string;
    isEvaluation?: boolean;
}

export interface PlanAnaliticoMatrixUnit {
    id: string;
    unitNumber: number;
    unitTitle: string;
    rows: PlanAnaliticoMatrixRow[];
}

const WEEKS_PER_TERM = 19;

const roundWeekly = (hours: number): string => {
    if (!hours || Number.isNaN(hours)) return '0';
    const val = hours / WEEKS_PER_TERM;
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
};

const createDefaultUnits = (): PlanAnaliticoMatrixUnit[] => [
    {
        id: 'unit-1',
        unitNumber: 1,
        unitTitle: 'UNIDAD 1.',
        rows: [
            { id: 'u1-t1', tema: 'Tema 1: ', semana: '1', docencia: '', practico: '', autonomo: '', rdaId: '', calificacion: '' },
            { id: 'u1-eval1', tema: 'Evaluación Primer Parcial', semana: '9', docencia: '', practico: '', autonomo: 'E.1', rdaId: '', calificacion: 'E.1:', isEvaluation: true },
        ],
    },
    {
        id: 'unit-2',
        unitNumber: 2,
        unitTitle: 'UNIDAD 2.',
        rows: [
            { id: 'u2-t1', tema: 'Tema 9: ', semana: '10', docencia: '', practico: '', autonomo: '', rdaId: '', calificacion: '' },
        ],
    },
    {
        id: 'unit-3',
        unitNumber: 3,
        unitTitle: 'UNIDAD 3.',
        rows: [
            { id: 'u3-t1', tema: 'Tema 14: ', semana: '15', docencia: '', practico: '', autonomo: '', rdaId: '', calificacion: '' },
            { id: 'u3-eval2', tema: 'Evaluación Segundo Parcial', semana: '18', docencia: '', practico: '', autonomo: 'E.2', rdaId: '', calificacion: 'E.2:', isEvaluation: true },
            { id: 'u3-eval3', tema: 'Evaluación Final', semana: '19', docencia: '', practico: '', autonomo: 'E.3', rdaId: '', calificacion: 'E.3:', isEvaluation: true },
        ],
    },
];

export const PlanAnaliticoMatrixSection: React.FC<PlanAnaliticoSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false,
    config,
}) => {
    const isDisabled = readOnly || cowork?.session?.readOnly;
    const headerColor = config?.headerColor || '#1e2a4a';
    const weeksLabel = config?.weeksLabel || '19 SEMANAS';
    const title = config?.title || '4. Metodología, Contenidos, Resultados de Aprendizaje';

    const horasDocencia = Number(formData?.HorasDocencia || 0);
    const horasPractico = Number(formData?.HorasPractico || 0);
    const horasAutonomo = Number(formData?.HorasAutonomo || 0);
    const totalHoras = Number(formData?.TotalHoras || horasDocencia + horasPractico + horasAutonomo);

    const units: PlanAnaliticoMatrixUnit[] =
        Array.isArray(formData?.Unidades) && formData.Unidades.length > 0
            ? formData.Unidades
            : createDefaultUnits();

    const rdaOptions: PlanAnaliticoOutcomeItem[] = Array.isArray(formData?.ResultadosAprendizaje)
        ? formData.ResultadosAprendizaje
        : [];

    const updateHours = (field: 'HorasDocencia' | 'HorasPractico' | 'HorasAutonomo', raw: string) => {
        const num = Number(raw) || 0;
        const nextDoc = field === 'HorasDocencia' ? num : horasDocencia;
        const nextPrac = field === 'HorasPractico' ? num : horasPractico;
        const nextAuto = field === 'HorasAutonomo' ? num : horasAutonomo;
        onUpdate(field, num);
        onUpdate('TotalHoras', nextDoc + nextPrac + nextAuto);
        onUpdate('HorasDocenciaSemana', roundWeekly(nextDoc));
        onUpdate('HorasPracticoSemana', roundWeekly(nextPrac));
        onUpdate('HorasAutonomoSemana', roundWeekly(nextAuto));
    };

    const saveUnits = (next: PlanAnaliticoMatrixUnit[]) => {
        onUpdate('Unidades', next);
        onUpdate('UnidadesPlan', next);
    };

    const handleAddUnit = () => {
        const nextNum = units.length + 1;
        saveUnits([
            ...units,
            {
                id: `unit-${Date.now()}`,
                unitNumber: nextNum,
                unitTitle: `UNIDAD ${nextNum}.`,
                rows: [
                    {
                        id: `row-${Date.now()}`,
                        tema: 'Tema: ',
                        semana: '',
                        docencia: '',
                        practico: '',
                        autonomo: '',
                        rdaId: '',
                        calificacion: '',
                    },
                ],
            },
        ]);
    };

    const handleUnitTitleChange = (unitIdx: number, value: string) => {
        saveUnits(units.map((u, i) => (i === unitIdx ? { ...u, unitTitle: value } : u)));
    };

    const handleRemoveUnit = (unitIdx: number) => {
        saveUnits(units.filter((_, i) => i !== unitIdx));
    };

    const handleAddRow = (unitIdx: number, isEvaluation = false) => {
        saveUnits(
            units.map((u, i) => {
                if (i !== unitIdx) return u;
                const newRow: PlanAnaliticoMatrixRow = isEvaluation
                    ? {
                          id: `eval-${Date.now()}`,
                          tema: 'Evaluación Parcial',
                          semana: '',
                          docencia: '',
                          practico: '',
                          autonomo: 'E.',
                          rdaId: '',
                          calificacion: 'E.:',
                          isEvaluation: true,
                      }
                    : {
                          id: `tema-${Date.now()}`,
                          tema: `Tema ${u.rows.length + 1}: `,
                          semana: '',
                          docencia: '',
                          practico: '',
                          autonomo: '',
                          rdaId: '',
                          calificacion: '',
                      };
                return { ...u, rows: [...u.rows, newRow] };
            })
        );
    };

    const handleRowChange = (unitIdx: number, rowIdx: number, patch: Partial<PlanAnaliticoMatrixRow>) => {
        saveUnits(
            units.map((u, i) => {
                if (i !== unitIdx) return u;
                return {
                    ...u,
                    rows: u.rows.map((r, j) => (j === rowIdx ? { ...r, ...patch } : r)),
                };
            })
        );
    };

    const handleRemoveRow = (unitIdx: number, rowIdx: number) => {
        saveUnits(
            units.map((u, i) => {
                if (i !== unitIdx) return u;
                return { ...u, rows: u.rows.filter((_, j) => j !== rowIdx) };
            })
        );
    };

    return (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Organización del aprendizaje en {weeksLabel.toLowerCase()} (Docencia, Práctico Experimental y Actividades Autónomas).
                    </p>
                </div>
                {!isDisabled && (
                    <button
                        type="button"
                        onClick={handleAddUnit}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0070f3] hover:bg-[#005bb5] text-white transition-colors cursor-pointer"
                    >
                        + Agregar unidad
                    </button>
                )}
            </div>

            {/* Cabecera de distribución horaria sobre 19 semanas */}
            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full border-collapse text-left text-xs">
                    <thead>
                        <tr style={{ backgroundColor: headerColor }} className="text-white text-center">
                            <th className="px-3 py-2 font-semibold border-r border-slate-600/40">Docencia</th>
                            <th className="px-3 py-2 font-semibold border-r border-slate-600/40">Práctico Experimental</th>
                            <th className="px-3 py-2 font-semibold border-r border-slate-600/40">Actividades Autónomas</th>
                            <th className="px-3 py-2 font-semibold">Total 100%</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                            <td className="px-3 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <input
                                    type="number"
                                    min={0}
                                    disabled={isDisabled}
                                    aria-label="Horas Docencia"
                                    value={horasDocencia}
                                    onChange={(e) => updateHours('HorasDocencia', e.target.value)}
                                    className="w-full text-center font-mono text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                                />
                            </td>
                            <td className="px-3 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <input
                                    type="number"
                                    min={0}
                                    disabled={isDisabled}
                                    aria-label="Horas Práctico Experimental"
                                    value={horasPractico}
                                    onChange={(e) => updateHours('HorasPractico', e.target.value)}
                                    className="w-full text-center font-mono text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                                />
                            </td>
                            <td className="px-3 py-2 border-r border-slate-200 dark:border-zinc-800">
                                <input
                                    type="number"
                                    min={0}
                                    disabled={isDisabled}
                                    aria-label="Horas Actividades Autónomas"
                                    value={horasAutonomo}
                                    onChange={(e) => updateHours('HorasAutonomo', e.target.value)}
                                    className="w-full text-center font-mono text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
                                />
                            </td>
                            <td className="px-3 py-2 text-center font-mono font-bold text-slate-900 dark:text-zinc-100">
                                {totalHoras} HORAS
                            </td>
                        </tr>
                        <tr className="bg-white dark:bg-zinc-950 text-center font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                            <td className="px-3 py-1.5 border-r border-slate-200 dark:border-zinc-800">
                                {roundWeekly(horasDocencia)} h/sem
                            </td>
                            <td className="px-3 py-1.5 border-r border-slate-200 dark:border-zinc-800">
                                {roundWeekly(horasPractico)} h/sem
                            </td>
                            <td className="px-3 py-1.5 border-r border-slate-200 dark:border-zinc-800">
                                {roundWeekly(horasAutonomo)} h/sem
                            </td>
                            <td className="px-3 py-1.5 font-semibold text-slate-700 dark:text-zinc-300">
                                HORAS / SEMANA ({WEEKS_PER_TERM})
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            {/* Unidades y filas semanales */}
            <div className="space-y-5">
                {units.map((unit, uIdx) => (
                    <div
                        key={unit.id || uIdx}
                        className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                            <input
                                type="text"
                                disabled={isDisabled}
                                value={unit.unitTitle}
                                onChange={(e) => handleUnitTitleChange(uIdx, e.target.value)}
                                className="flex-1 min-w-[200px] text-xs font-bold uppercase px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                            />
                            {!isDisabled && (
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleAddRow(uIdx, false)}
                                        className="px-2.5 py-1 rounded text-xs font-medium bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-[#0070f3] cursor-pointer"
                                    >
                                        + Tema
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleAddRow(uIdx, true)}
                                        className="px-2.5 py-1 rounded text-xs font-medium bg-white dark:bg-zinc-950 border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                                    >
                                        + Evaluación
                                    </button>
                                    {units.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveUnit(uIdx)}
                                            className="px-2 py-1 rounded text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                        >
                                            Eliminar unidad
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                    <tr style={{ backgroundColor: headerColor }} className="text-white text-[11px]">
                                        <th className="px-2.5 py-2 w-[22%] border-r border-slate-600/40">Contenidos (Temas)</th>
                                        <th className="px-2 py-2 w-[6%] text-center border-r border-slate-600/40">Sem.</th>
                                        <th className="px-2.5 py-2 w-[18%] border-r border-slate-600/40">Docencia (Metodología)</th>
                                        <th className="px-2.5 py-2 w-[18%] border-r border-slate-600/40">Práctico Experimental</th>
                                        <th className="px-2.5 py-2 w-[18%] border-r border-slate-600/40">Actividades Autónomas</th>
                                        <th className="px-2 py-2 w-[7%] text-center border-r border-slate-600/40">ID RDA</th>
                                        <th className="px-2 py-2 w-[7%] text-center border-r border-slate-600/40">Calif.</th>
                                        {!isDisabled && <th className="px-2 py-2 w-[4%] text-center">×</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                                    {unit.rows.map((row, rIdx) => (
                                        <tr
                                            key={row.id || rIdx}
                                            className={
                                                row.isEvaluation
                                                    ? 'bg-amber-50/60 dark:bg-amber-950/20'
                                                    : 'bg-white dark:bg-zinc-950'
                                            }
                                        >
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                <textarea
                                                    rows={2}
                                                    disabled={isDisabled}
                                                    value={row.tema}
                                                    onChange={(e) => handleRowChange(uIdx, rIdx, { tema: e.target.value })}
                                                    className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3] resize-y"
                                                />
                                            </td>
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                <input
                                                    type="text"
                                                    disabled={isDisabled}
                                                    value={row.semana}
                                                    onChange={(e) => handleRowChange(uIdx, rIdx, { semana: e.target.value })}
                                                    placeholder="1"
                                                    className="w-full text-center font-mono text-xs px-1 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                                                />
                                            </td>
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                <textarea
                                                    rows={2}
                                                    disabled={isDisabled}
                                                    value={row.docencia}
                                                    onChange={(e) => handleRowChange(uIdx, rIdx, { docencia: e.target.value })}
                                                    className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3] resize-y"
                                                />
                                            </td>
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                <textarea
                                                    rows={2}
                                                    disabled={isDisabled}
                                                    value={row.practico}
                                                    onChange={(e) => handleRowChange(uIdx, rIdx, { practico: e.target.value })}
                                                    className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3] resize-y"
                                                />
                                            </td>
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                <textarea
                                                    rows={2}
                                                    disabled={isDisabled}
                                                    value={row.autonomo}
                                                    onChange={(e) => handleRowChange(uIdx, rIdx, { autonomo: e.target.value })}
                                                    className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3] resize-y"
                                                />
                                            </td>
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                {rdaOptions.length > 0 ? (
                                                    <select
                                                        disabled={isDisabled}
                                                        value={row.rdaId}
                                                        onChange={(e) => handleRowChange(uIdx, rIdx, { rdaId: e.target.value })}
                                                        className="w-full text-center font-mono text-xs px-1 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                                                    >
                                                        <option value="">—</option>
                                                        {rdaOptions.map((r, idx) => (
                                                            <option key={`${r.id}-${idx}`} value={r.id}>
                                                                {r.id}
                                                            </option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <input
                                                        type="text"
                                                        disabled={isDisabled}
                                                        value={row.rdaId}
                                                        onChange={(e) => handleRowChange(uIdx, rIdx, { rdaId: e.target.value })}
                                                        placeholder="RA1"
                                                        className="w-full text-center font-mono text-xs px-1 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                                                    />
                                                )}
                                            </td>
                                            <td className="p-1.5 border-r border-slate-200 dark:border-zinc-800 align-top">
                                                <input
                                                    type="text"
                                                    disabled={isDisabled}
                                                    value={row.calificacion}
                                                    onChange={(e) => handleRowChange(uIdx, rIdx, { calificacion: e.target.value })}
                                                    placeholder="E.1:"
                                                    className="w-full text-center font-mono text-xs px-1 py-1 rounded border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 outline-none focus:border-[#0070f3]"
                                                />
                                            </td>
                                            {!isDisabled && (
                                                <td className="p-1.5 text-center align-top">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveRow(uIdx, rIdx)}
                                                        aria-label={`Eliminar fila ${rIdx + 1}`}
                                                        className="px-1.5 py-0.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                                                    >
                                                        ×
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};
