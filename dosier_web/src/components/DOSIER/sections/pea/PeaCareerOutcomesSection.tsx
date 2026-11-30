import React, { useEffect, useState, useContext } from 'react';
import { CoWorkEditor } from '../../../../core/cowork/components/CoWorkEditor';
import type { CoWorkHandle } from '../../../../core/cowork/types';
import { DocumentDataContext } from '../../../../core/documents/context/DocumentDataContext';
import {
    carreraCurricularService,
    type RdasOficialesPeaResponse,
    type RdaOficialPeaItem
} from '../../../../services/carreraCurricularService';

interface PeaCareerOutcomesSectionProps {
    formData?: Record<string, unknown>;
    cowork: CoWorkHandle;
    onUpdate: (field: string, value: unknown, meta?: { source?: 'local' | 'remote' }) => void;
    readOnly?: boolean;
    config?: Record<string, unknown>;
}

const escapeHtml = (text: string): string =>
    text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const buildRdasHtml = (items: RdaOficialPeaItem[]): string => {
    if (items.length === 0) return '';
    const lis = items
        .map(item => {
            const nivelSuffix = item.nivel_aporte ? ` <em>(Nivel: ${escapeHtml(item.nivel_aporte)})</em>` : '';
            return `<li><p><strong>${escapeHtml(item.codigo)}:</strong> ${escapeHtml(item.descripcion)}${nivelSuffix}</p></li>`;
        })
        .join('');
    return `<ol>${lis}</ol>`;
};

/**
 * Sección D oficial del PEA:
 * Resultados de Aprendizaje de la Carrera a los que la Asignatura Aporta.
 */
export const PeaCareerOutcomesSection: React.FC<PeaCareerOutcomesSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false
}) => {
    const contextData = useContext(DocumentDataContext) as Record<string, unknown> | null;
    const data = formData || contextData || {};

    const idCarrera = Number(data.IdCarrera ?? data.id_carrera ?? 0);
    const idMalla = Number(data.IdMalla ?? data.id_malla ?? 0) || null;
    const idAsignatura = Number(data.IdAsignatura ?? data.id_asignatura ?? 0) || null;

    const [catalogo, setCatalogo] = useState<RdasOficialesPeaResponse | null>(null);
    const [showCatalogo, setShowCatalogo] = useState(true);

    useEffect(() => {
        if (!idCarrera || idCarrera <= 0) return;
        let mounted = true;
        carreraCurricularService
            .getRdasOficialesParaPea(idCarrera, idMalla, idAsignatura)
            .then(res => {
                if (mounted) setCatalogo(res);
            })
            .catch(() => {
                if (mounted) setCatalogo(null);
            });
        return () => {
            mounted = false;
        };
    }, [idCarrera, idMalla, idAsignatura]);

    const rdasOficiales = catalogo?.resultados ?? [];
    const rdasTributados = rdasOficiales.filter(r => r.tributa_asignatura);

    const insertarEnEditor = (items: RdaOficialPeaItem[]) => {
        if (readOnly || items.length === 0) return;
        const html = buildRdasHtml(items);
        window.dispatchEvent(
            new CustomEvent('dosier:hydrate-richtext', {
                detail: { field: 'RdaCarrera', html }
            })
        );
    };

    return (
        <div className="w-full space-y-4 animate-fade-in font-sans">
            <p className="text-xs text-text-dim leading-relaxed">
                Especifique los resultados de aprendizaje del <strong className="text-text-main font-semibold">perfil de egreso</strong> de la carrera a los cuales tributa directamente la asignatura.
            </p>

            {/* Referencia Oficial de Carrera (administrada por Coordinación de Carrera) */}
            {rdasOficiales.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800">
                        <div className="space-y-0.5">
                            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                Catálogo oficial de RDAs — {catalogo?.nombre_carrera}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                                {rdasTributados.length > 0
                                    ? `${rdasTributados.length} de ${rdasOficiales.length} resultados asignados a esta asignatura en la matriz de tributación.`
                                    : `${rdasOficiales.length} resultados registrados por Coordinación de Carrera.`}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {!readOnly && rdasTributados.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => insertarEnEditor(rdasTributados)}
                                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer"
                                >
                                    Insertar tributados ({rdasTributados.length})
                                </button>
                            )}
                            {!readOnly && (
                                <button
                                    type="button"
                                    onClick={() => insertarEnEditor(rdasOficiales)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                >
                                    Insertar todos
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowCatalogo(prev => !prev)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                            >
                                {showCatalogo ? 'Ocultar' : 'Mostrar'}
                            </button>
                        </div>
                    </div>

                    {showCatalogo && (
                        <ul className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                            {rdasOficiales.map(rda => (
                                <li
                                    key={rda.id_resultado_perfil}
                                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                                >
                                    <div className="space-y-0.5 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-mono font-semibold text-slate-800 dark:text-zinc-200">
                                                {rda.codigo}
                                            </span>
                                            {rda.tributa_asignatura && (
                                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    <span>
                                                        Tributa{rda.nivel_aporte ? ` · ${rda.nivel_aporte}` : ''}
                                                    </span>
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                                            {rda.descripcion}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            <div className="rounded-xl border border-border-thin bg-surface shadow-2xs overflow-hidden">
                <CoWorkEditor
                    field="RdaCarrera"
                    cowork={cowork}
                    readOnly={readOnly}
                    toolbarMode="apa_full"
                    placeholder="1. Aplica principios técnicos para la resolución de problemáticas tecnológicas...&#10;2. Demuestra capacidad de trabajo en equipo multidisciplinario..."
                    onChange={(html, meta) => onUpdate('RdaCarrera', html, meta)}
                />
            </div>
        </div>
    );
};
