/**
 * @file PlanAnaliticoProperties.tsx
 * @description Panel lateral de propiedades del Builder (/admin/documentos) para los 7 bloques
 * oficiales del Formato Plan Analítico 2026 del ISTPET.
 */

import React from 'react';
import type { DocumentBlock } from '../../types';
import { ColorPickerField } from './SharedColorPicker';

interface PlanAnaliticoPropertiesProps {
    block: DocumentBlock;
    onUpdateConfig: (blockId: string, key: string, value: any) => void;
}

const inputCls =
    'w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-800 dark:text-zinc-100 focus:outline-none focus:border-[#0070f3]';

const labelCls = 'block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1';

export const PlanAnaliticoProperties: React.FC<PlanAnaliticoPropertiesProps> = ({
    block,
    onUpdateConfig,
}) => {
    const config = block.config || {};

    if (block.type === 'plan_analitico_general_section') {
        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-doc-title`} className={labelCls}>Encabezado superior del documento</label>
                    <input
                        id={`${block.id}-doc-title`}
                        type="text"
                        className={inputCls}
                        value={config.documentTitle || 'PLAN ANALÍTICO DE LA ASIGNATURA: {{NombreAsignatura}}'}
                        onChange={(e) => onUpdateConfig(block.id, 'documentTitle', e.target.value)}
                    />
                </div>
                <div>
                    <label htmlFor={`${block.id}-sec-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-sec-title`}
                        type="text"
                        className={inputCls}
                        value={config.sectionTitle || block.title || '1.  DATOS INFORMATIVOS'}
                        onChange={(e) => onUpdateConfig(block.id, 'sectionTitle', e.target.value)}
                    />
                </div>
                <div>
                    <label htmlFor={`${block.id}-header-text`} className={labelCls}>Cabecera de tabla</label>
                    <input
                        id={`${block.id}-header-text`}
                        type="text"
                        className={inputCls}
                        value={config.headerText || 'Información General'}
                        onChange={(e) => onUpdateConfig(block.id, 'headerText', e.target.value)}
                    />
                </div>
                <ColorPickerField
                    label="Color institucional de cabecera"
                    value={config.headerColor || '#1e2a4a'}
                    onChange={(val) => onUpdateConfig(block.id, 'headerColor', val)}
                />
            </div>
        );
    }

    if (block.type === 'plan_analitico_objective_section') {
        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-obj-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-obj-title`}
                        type="text"
                        className={inputCls}
                        value={config.title || block.title || '2.  OBJETIVO GENERAL'}
                        onChange={(e) => onUpdateConfig(block.id, 'title', e.target.value)}
                    />
                </div>
                <div>
                    <label htmlFor={`${block.id}-obj-placeholder`} className={labelCls}>Texto de guía (placeholder para el docente)</label>
                    <textarea
                        id={`${block.id}-obj-placeholder`}
                        rows={3}
                        className={inputCls}
                        value={config.placeholder || ''}
                        onChange={(e) => onUpdateConfig(block.id, 'placeholder', e.target.value)}
                        placeholder="Redacte el objetivo general de la asignatura..."
                    />
                </div>
            </div>
        );
    }

    if (block.type === 'plan_analitico_outcomes_section') {
        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-out-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-out-title`}
                        type="text"
                        className={inputCls}
                        value={config.title || block.title || '3.  RESULTADOS DE APRENDIZAJE DE LA ASIGNATURA'}
                        onChange={(e) => onUpdateConfig(block.id, 'title', e.target.value)}
                    />
                </div>
                <ColorPickerField
                    label="Color de cabecera de tabla"
                    value={config.headerColor || '#1e2a4a'}
                    onChange={(val) => onUpdateConfig(block.id, 'headerColor', val)}
                />
            </div>
        );
    }

    if (block.type === 'plan_analitico_methodology_matrix_section') {
        const hours = config.hours || {
            docenciaHoras: '64',
            practicoHoras: '32',
            autonomoHoras: '64',
            totalHoras: '160',
        };
        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-mat-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-mat-title`}
                        type="text"
                        className={inputCls}
                        value={config.title || block.title || '4.  METODOLOGÍA, CONTENIDOS, RESULTADOS DE APRENDIZAJE'}
                        onChange={(e) => onUpdateConfig(block.id, 'title', e.target.value)}
                    />
                </div>
                <div>
                    <label htmlFor={`${block.id}-weeks-label`} className={labelCls}>Etiqueta vertical de semanas</label>
                    <input
                        id={`${block.id}-weeks-label`}
                        type="text"
                        className={inputCls}
                        value={config.weeksLabel || '19 SEMANAS'}
                        onChange={(e) => onUpdateConfig(block.id, 'weeksLabel', e.target.value)}
                    />
                </div>
                <ColorPickerField
                    label="Color de cabecera de matriz"
                    value={config.headerColor || '#1e2a4a'}
                    onChange={(val) => onUpdateConfig(block.id, 'headerColor', val)}
                />
                <div className="grid grid-cols-2 gap-2">
                    <div>
                        <label htmlFor={`${block.id}-horas-doc`} className={labelCls}>Horas Docencia (ref.)</label>
                        <input
                            id={`${block.id}-horas-doc`}
                            type="text"
                            className={inputCls}
                            value={hours.docenciaHoras ?? ''}
                            onChange={(e) =>
                                onUpdateConfig(block.id, 'hours', { ...hours, docenciaHoras: e.target.value })
                            }
                        />
                    </div>
                    <div>
                        <label htmlFor={`${block.id}-horas-prac`} className={labelCls}>Horas Práctico (ref.)</label>
                        <input
                            id={`${block.id}-horas-prac`}
                            type="text"
                            className={inputCls}
                            value={hours.practicoHoras ?? ''}
                            onChange={(e) =>
                                onUpdateConfig(block.id, 'hours', { ...hours, practicoHoras: e.target.value })
                            }
                        />
                    </div>
                    <div>
                        <label htmlFor={`${block.id}-horas-aut`} className={labelCls}>Horas Autónomo (ref.)</label>
                        <input
                            id={`${block.id}-horas-aut`}
                            type="text"
                            className={inputCls}
                            value={hours.autonomoHoras ?? ''}
                            onChange={(e) =>
                                onUpdateConfig(block.id, 'hours', { ...hours, autonomoHoras: e.target.value })
                            }
                        />
                    </div>
                    <div>
                        <label htmlFor={`${block.id}-horas-tot`} className={labelCls}>Total Horas (ref.)</label>
                        <input
                            id={`${block.id}-horas-tot`}
                            type="text"
                            className={inputCls}
                            value={hours.totalHoras ?? ''}
                            onChange={(e) =>
                                onUpdateConfig(block.id, 'hours', { ...hours, totalHoras: e.target.value })
                            }
                        />
                    </div>
                </div>
            </div>
        );
    }

    if (block.type === 'plan_analitico_resources_section') {
        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-res-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-res-title`}
                        type="text"
                        className={inputCls}
                        value={config.title || block.title || '5.  RECURSOS DIDÁCTICOS / INFORMATIZACIÓN DEL APRENDIZAJE'}
                        onChange={(e) => onUpdateConfig(block.id, 'title', e.target.value)}
                    />
                </div>
                <div>
                    <label htmlFor={`${block.id}-adaptacion`} className={labelCls}>Adaptación Curricular por defecto</label>
                    <select
                        id={`${block.id}-adaptacion`}
                        className={inputCls}
                        value={config.adaptacionCurricular || 'no_aplica'}
                        onChange={(e) => onUpdateConfig(block.id, 'adaptacionCurricular', e.target.value)}
                    >
                        <option value="no_aplica">No aplica</option>
                        <option value="aplica">Aplica</option>
                    </select>
                </div>
            </div>
        );
    }

    if (block.type === 'plan_analitico_evaluation_section') {
        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-eval-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-eval-title`}
                        type="text"
                        className={inputCls}
                        value={config.title || block.title || '6.  EVALUACIÓN'}
                        onChange={(e) => onUpdateConfig(block.id, 'title', e.target.value)}
                    />
                </div>
                <ColorPickerField
                    label="Color de cabecera de evaluación"
                    value={config.headerColor || '#1e2a4a'}
                    onChange={(val) => onUpdateConfig(block.id, 'headerColor', val)}
                />
            </div>
        );
    }

    if (block.type === 'plan_analitico_signatures_section') {
        const signatories =
            Array.isArray(config.signatories) && config.signatories.length === 3
                ? config.signatories
                : [
                      { key: 'elaborado', header: 'ELABORADO', cargo: 'Docente' },
                      { key: 'revisado', header: 'REVISADO', cargo: 'Coordinador de Carrera' },
                      { key: 'aprobado', header: 'APROBADO', cargo: 'Coordinador Académico' },
                  ];

        return (
            <div className="space-y-4">
                <div>
                    <label htmlFor={`${block.id}-sig-title`} className={labelCls}>Título de sección</label>
                    <input
                        id={`${block.id}-sig-title`}
                        type="text"
                        className={inputCls}
                        value={config.title || block.title || '7.  FIRMAS DE RESPONSABILIDAD'}
                        onChange={(e) => onUpdateConfig(block.id, 'title', e.target.value)}
                    />
                </div>
                <div>
                    <label htmlFor={`${block.id}-sig-height`} className={labelCls}>Alto de recuadro de firma (px)</label>
                    <input
                        id={`${block.id}-sig-height`}
                        type="number"
                        min={50}
                        max={160}
                        className={inputCls}
                        value={config.signatureBoxHeight ?? 80}
                        onChange={(e) =>
                            onUpdateConfig(block.id, 'signatureBoxHeight', Number(e.target.value) || 80)
                        }
                    />
                </div>
                <ColorPickerField
                    label="Color de cabecera de firmas"
                    value={config.headerColor || '#1e2a4a'}
                    onChange={(val) => onUpdateConfig(block.id, 'headerColor', val)}
                />
                <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                        Cargos de los 3 firmantes
                    </span>
                    {signatories.map((sig: any, idx: number) => (
                        <div key={sig.key || idx}>
                            <label htmlFor={`${block.id}-sig-${sig.key || idx}`} className={labelCls}>{sig.header}</label>
                            <input
                                id={`${block.id}-sig-${sig.key || idx}`}
                                type="text"
                                className={inputCls}
                                value={sig.cargo || ''}
                                onChange={(e) => {
                                    const next = signatories.map((item: any, i: number) =>
                                        i === idx ? { ...item, cargo: e.target.value } : item
                                    );
                                    onUpdateConfig(block.id, 'signatories', next);
                                }}
                            />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return null;
};
