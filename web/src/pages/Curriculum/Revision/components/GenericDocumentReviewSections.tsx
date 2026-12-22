import React, { useMemo } from 'react';
import { SectionObservationColumn } from './SectionObservationColumn';
import type { ProjectDetail, SectionComment } from '../types/revisionTecnicaTypes';
import type { DocumentValidationResultDto } from '../../../../services/documentPortfolioService';
import { DocumentTemplateRegistry, type SectionSchema } from '../../../../core/documents/registry/DocumentTemplateRegistry';

interface GenericDocumentReviewSectionsProps {
    templateCode: string;
    templateName: string;
    templateSections: any[];
    project: ProjectDetail;
    docSnapshot: Record<string, any>;
    validationResult?: DocumentValidationResultDto | null;
    comments: Record<string, SectionComment[]>;
    canAudit: boolean;
    readOnly: boolean;
    submitting: boolean;
    isListening: boolean;
    onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
    onSaveComment: (section: string, text: string) => Promise<void>;
    onRemoveComment: (section: string, id: number) => Promise<void>;
    onStartListening: (onTranscript?: (text: string) => void) => void;
}

const formatKeyLabel = (key: string): string => {
    return key
        .replace(/_/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^./, (c) => c.toUpperCase());
};

const resolveSnapshotValue = (snapshot: Record<string, any>, fieldName: string): any => {
    if (!snapshot || !fieldName) return undefined;
    if (snapshot[fieldName] !== undefined) return snapshot[fieldName];
    const snake = fieldName
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase();
    if (snapshot[snake] !== undefined) return snapshot[snake];
    const lower = fieldName.toLowerCase();
    const matchedKey = Object.keys(snapshot).find((k) => k.toLowerCase() === lower || k.toLowerCase() === snake);
    return matchedKey ? snapshot[matchedKey] : undefined;
};

const renderValueContent = (value: any): React.ReactNode => {
    if (value === null || value === undefined || value === '') {
        return <span className="text-xs text-slate-400 dark:text-zinc-500">Sin contenido registrado</span>;
    }

    if (typeof value === 'boolean') {
        return <span className="text-xs font-medium text-slate-800 dark:text-zinc-200">{value ? 'Sí' : 'No'}</span>;
    }

    if (typeof value === 'number') {
        return <span className="text-xs font-mono font-semibold text-slate-900 dark:text-zinc-100">{value}</span>;
    }

    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) {
            return <span className="text-xs text-slate-400 dark:text-zinc-500">Sin contenido registrado</span>;
        }
        // Intentar parsear JSON embebido (listas/tablas guardadas como string)
        if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
            try {
                const parsed = JSON.parse(trimmed);
                return renderValueContent(parsed);
            } catch {
                // Continuar como texto plano
            }
        }
        return (
            <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {trimmed}
            </p>
        );
    }

    if (Array.isArray(value)) {
        if (value.length === 0) {
            return <span className="text-xs text-slate-400 dark:text-zinc-500">Sin registros</span>;
        }

        if (typeof value[0] === 'object' && value[0] !== null) {
            const columns = Array.from(
                new Set(
                    value.flatMap((row) =>
                        row && typeof row === 'object'
                            ? Object.keys(row).filter((k) => !k.startsWith('_') && k !== 'id')
                            : []
                    )
                )
            );

            if (columns.length === 0) {
                return <span className="text-xs text-slate-400 dark:text-zinc-500">Sin registros</span>;
            }

            return (
                <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-zinc-950">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                {columns.map((col) => (
                                    <th key={col} className="py-2 px-3 whitespace-nowrap">
                                        {formatKeyLabel(col)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                            {value.map((row, idx) => (
                                <tr key={idx} className="align-top">
                                    {columns.map((col) => {
                                        const cell = row?.[col];
                                        const text =
                                            cell === null || cell === undefined || cell === ''
                                                ? '—'
                                                : typeof cell === 'object'
                                                    ? JSON.stringify(cell)
                                                    : String(cell);
                                        return (
                                            <td key={col} className="py-2 px-3 text-slate-700 dark:text-zinc-200 whitespace-pre-wrap">
                                                {text}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            );
        }

        return (
            <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-zinc-200">
                {value.map((item, idx) => (
                    <li key={idx}>{String(item)}</li>
                ))}
            </ul>
        );
    }

    if (typeof value === 'object') {
        const entries = Object.entries(value).filter(([k]) => !k.startsWith('_'));
        if (entries.length === 0) {
            return <span className="text-xs text-slate-400 dark:text-zinc-500">Sin datos</span>;
        }
        return (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {entries.map(([k, v]) => (
                    <div key={k} className="space-y-0.5">
                        <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            {formatKeyLabel(k)}
                        </dt>
                        <dd className="text-xs font-medium text-slate-800 dark:text-zinc-200">
                            {v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)}
                        </dd>
                    </div>
                ))}
            </dl>
        );
    }

    return <span className="text-xs text-slate-700 dark:text-zinc-200">{String(value)}</span>;
};

const CUSTOM_SECTION_FIELD_MAP: Record<string, { name: string; label: string }[]> = {
    plan_analitico_general_section: [
        { name: 'NombreAsignatura', label: 'Asignatura' },
        { name: 'CodigoCarrera', label: 'Código de carrera' },
        { name: 'Carrera', label: 'Carrera' },
        { name: 'PeriodoAcademico', label: 'Período académico' },
        { name: 'Modalidad', label: 'Modalidad' },
        { name: 'Nivel', label: 'Semestre / Nivel' },
        { name: 'Creditos', label: 'Créditos' },
        { name: 'ProfesorResponsable', label: 'Docente responsable' },
        { name: 'HorarioTutoria', label: 'Horario de tutoría' },
        { name: 'EmailDocente', label: 'Correo institucional' },
        { name: 'HorasDocencia', label: 'Horas de docencia' },
        { name: 'HorasPractico', label: 'Horas práctico experimental' },
        { name: 'HorasAutonomo', label: 'Horas autónomo' },
        { name: 'TotalHoras', label: 'Total de horas' },
    ],
    plan_analitico_objective_section: [
        { name: 'ObjetivoGeneral', label: 'Objetivo general de la asignatura' },
    ],
    plan_analitico_outcomes_section: [
        { name: 'ResultadosAprendizaje', label: 'Resultados de aprendizaje' },
    ],
    plan_analitico_methodology_matrix_section: [
        { name: 'Unidades', label: 'Matriz de unidades y planificación semanal (19 semanas)' },
    ],
    plan_analitico_resources_section: [
        { name: 'RecursosDidacticos', label: 'Recursos didácticos' },
        { name: 'AdaptacionCurricular', label: 'Adaptación curricular' },
        { name: 'AdaptacionDetalle', label: 'Detalle de adaptación curricular' },
    ],
    plan_analitico_evaluation_section: [
        { name: 'MatrizEvaluacion', label: 'Sistema de evaluación' },
    ],
    plan_analitico_signatures_section: [
        { name: 'FirmaElaboradoDocente', label: 'Elaborado por (Docente)' },
        { name: 'FirmaRevisadoCoord', label: 'Revisado por (Coordinación de Carrera)' },
        { name: 'FirmaAprobadoAcad', label: 'Aprobado por (Coordinación Académica)' },
    ],
};

export const GenericDocumentReviewSections: React.FC<GenericDocumentReviewSectionsProps> = ({
    templateCode,
    templateName,
    templateSections,
    project,
    docSnapshot,
    validationResult,
    comments,
    canAudit,
    readOnly,
    submitting,
    isListening,
    onScroll,
    onSaveComment,
    onRemoveComment,
    onStartListening,
}) => {
    const resolvedSections = useMemo(() => {
        const registrySchema = DocumentTemplateRegistry[templateCode?.toUpperCase?.() || ''];
        const sourceSections: SectionSchema[] =
            Array.isArray(templateSections) && templateSections.length > 0
                ? templateSections
                : registrySchema?.sections || [];

        if (sourceSections.length > 0) {
            return sourceSections.map((sec, idx) => {
                const sectionId = sec.id || `section_${idx + 1}`;
                const configuredFields = sec.config?.fields || [];
                const fallbackFields = configuredFields.length > 0
                    ? configuredFields.map((f) => ({ name: f.name, label: f.label || formatKeyLabel(f.name) }))
                    : (CUSTOM_SECTION_FIELD_MAP[sectionId] || []);

                return {
                    id: sectionId,
                    label: sec.label || `Sección ${idx + 1}`,
                    fields: fallbackFields.map((f) => ({
                        name: f.name,
                        label: f.label,
                        value: resolveSnapshotValue(docSnapshot, f.name),
                    })),
                };
            });
        }

        // Fallback completamente dinámico desde las claves del snapshot si no hay esquema
        const keys = Object.keys(docSnapshot || {}).filter(
            (k) => !k.startsWith('_') && !k.endsWith('_base64')
        );
        return [
            {
                id: 'contenido_general',
                label: 'Contenido del documento',
                fields: keys.map((k) => ({
                    name: k,
                    label: formatKeyLabel(k),
                    value: docSnapshot[k],
                })),
            },
        ];
    }, [templateCode, templateSections, docSnapshot]);

    // Claves del snapshot que no aparecen en ninguna sección configurada (para no omitir datos reales)
    const unmappedFields = useMemo(() => {
        const mappedLower = new Set<string>();
        resolvedSections.forEach((sec) => {
            sec.fields.forEach((f) => {
                mappedLower.add(f.name.toLowerCase());
                mappedLower.add(f.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase());
            });
        });

        return Object.entries(docSnapshot || {})
            .filter(([k, v]) => {
                if (k.startsWith('_') || k.endsWith('_base64')) return false;
                if (mappedLower.has(k.toLowerCase())) return false;
                if (v === null || v === undefined || v === '') return false;
                if (Array.isArray(v) && v.length === 0) return false;
                return true;
            })
            .map(([k, v]) => ({
                name: k,
                label: formatKeyLabel(k),
                value: v,
            }));
    }, [resolvedSections, docSnapshot]);

    const finalSections = useMemo(() => {
        if (unmappedFields.length === 0) return resolvedSections;
        // Si las secciones configuradas tienen campos vacíos porque usan componentes custom (ej. Plan Analítico),
        // agrupamos los datos reales del snapshot de forma legible
        const hasAnyMappedField = resolvedSections.some((s) => s.fields.length > 0);
        if (!hasAnyMappedField) {
            return [
                {
                    id: 'datos_documento',
                    label: 'Datos y secciones registradas',
                    fields: unmappedFields,
                },
            ];
        }
        return [
            ...resolvedSections,
            {
                id: 'datos_adicionales',
                label: 'Información adicional registrada',
                fields: unmappedFields,
            },
        ];
    }, [resolvedSections, unmappedFields]);

    return (
        <div
            onScroll={onScroll}
            className="h-full overflow-y-auto pt-20 pb-16 px-4 sm:px-8 bg-slate-50 dark:bg-zinc-950"
        >
            <div className="max-w-[1360px] mx-auto space-y-6">
                {/* Ficha técnica resumen del instrumento */}
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-zinc-800 pb-4">
                        <div>
                            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                {templateName} · {templateCode}
                            </p>
                            <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                                {project.title}
                            </h2>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0070f3] dark:text-blue-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0070f3]" />
                            <span>{project.status}</span>
                        </span>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                        {project.carrera && (
                            <div>
                                <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">Carrera</dt>
                                <dd className="font-semibold text-slate-800 dark:text-zinc-200 mt-0.5">{project.carrera}</dd>
                            </div>
                        )}
                        {project.docente_elaborador && (
                            <div>
                                <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">Responsable</dt>
                                <dd className="font-semibold text-slate-800 dark:text-zinc-200 mt-0.5">{project.docente_elaborador}</dd>
                            </div>
                        )}
                        {project.periodo && (
                            <div>
                                <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">Período</dt>
                                <dd className="font-semibold text-slate-800 dark:text-zinc-200 mt-0.5">{project.periodo}</dd>
                            </div>
                        )}
                        {project.semestre_nivel && (
                            <div>
                                <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">Semestre</dt>
                                <dd className="font-semibold text-slate-800 dark:text-zinc-200 mt-0.5">{project.semestre_nivel}</dd>
                            </div>
                        )}
                    </dl>

                    {/* Validaciones normativas del backend (IDocumentValidator) */}
                    {validationResult && !validationResult.is_valid && validationResult.errors.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-1.5">
                            <p className="text-[11px] font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                Validaciones normativas pendientes ({validationResult.errors.length})
                            </p>
                            <ul className="space-y-1 text-xs text-slate-700 dark:text-zinc-300">
                                {validationResult.errors.map((err, idx) => (
                                    <li key={idx} className="flex items-start gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                                        <span>{err}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>

                {/* Secciones del documento + columna de observaciones */}
                <div className="space-y-6">
                    {finalSections.map((section) => {
                        const sectionComments = comments[section.id] || [];
                        return (
                            <section
                                key={section.id}
                                id={`section-${section.id}`}
                                className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                            >
                                <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-5">
                                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-3">
                                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                            {section.label}
                                        </h3>
                                        {sectionComments.length > 0 && (
                                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                <span>{sectionComments.length} {sectionComments.length === 1 ? 'observación' : 'observaciones'}</span>
                                            </span>
                                        )}
                                    </div>

                                    {section.fields.length === 0 ? (
                                        <p className="text-xs text-slate-400 dark:text-zinc-500">
                                            Sin campos registrados en esta sección. Puedes revisar el documento completo en la pestaña PDF oficial.
                                        </p>
                                    ) : (
                                        <div className="space-y-4">
                                            {section.fields.map((field) => (
                                                <div key={field.name} className="space-y-1.5">
                                                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                                        {field.label}
                                                    </div>
                                                    <div>{renderValueContent(field.value)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="lg:col-span-4">
                                    <SectionObservationColumn
                                        sectionKey={section.id}
                                        sectionLabel={section.label}
                                        comments={sectionComments}
                                        canAudit={canAudit}
                                        readOnly={readOnly}
                                        submitting={submitting}
                                        isListening={isListening}
                                        onSaveComment={onSaveComment}
                                        onRemoveComment={onRemoveComment}
                                        onStartListening={onStartListening}
                                    />
                                </div>
                            </section>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};
