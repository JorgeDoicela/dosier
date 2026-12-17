import React from 'react';
import type { SemesterGroup } from '../utils/semesterGrouping';

interface SemesterSectionListProps<T> {
    groups: SemesterGroup<T>[];
    /**
     * 'default': secciones con separación amplia para páginas de portafolio y supervisión (grids o listas).
     * 'compact': secciones más condensadas para paneles integrados en dashboards de 2 columnas.
     */
    variant?: 'default' | 'compact';
    /** Etiqueta singular/plural del conteo al extremo derecho (ej. asignatura / instrumento). */
    itemNoun?: {
        singular: string;
        plural: string;
    };
    renderGroupContent: (items: T[], group: SemesterGroup<T>) => React.ReactNode;
    className?: string;
}

const DEFAULT_NOUN = {
    singular: 'asignatura',
    plural: 'asignaturas',
};

export function SemesterSectionList<T>({
    groups,
    variant = 'default',
    itemNoun = DEFAULT_NOUN,
    renderGroupContent,
    className = '',
}: SemesterSectionListProps<T>) {
    const isCompact = variant === 'compact';

    return (
        <div
            className={`${isCompact ? 'space-y-5' : 'space-y-8'} ${className}`.trim()}
            data-testid="semester-section-list"
        >
            {groups.map((group) => {
                const count = group.items.length;
                const countLabel = `${count} ${count === 1 ? itemNoun.singular : itemNoun.plural}`;
                const headingId = `semester-heading-${group.key}`;

                return (
                    <section
                        key={group.key}
                        aria-labelledby={headingId}
                        data-semester-group={group.key}
                        className={isCompact ? 'space-y-2' : 'space-y-4'}
                    >
                        {/* Cabecera editorial sobria Modern Enterprise Docs (sin cápsulas ni iconos decorativos) */}
                        <div className="flex items-center gap-3">
                            <div className="flex items-baseline gap-2.5 shrink-0">
                                {group.badgeNumber !== '--' && (
                                    <span
                                        className={
                                            isCompact
                                                ? 'font-mono text-xs font-semibold text-[#0070f3] dark:text-blue-400 tabular-nums'
                                                : 'font-mono text-sm font-semibold text-[#0070f3] dark:text-blue-400 tabular-nums'
                                        }
                                    >
                                        {group.badgeNumber}
                                    </span>
                                )}
                                <h2
                                    id={headingId}
                                    className={
                                        isCompact
                                            ? 'text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-tight'
                                            : 'text-base sm:text-lg font-bold text-slate-900 dark:text-zinc-100 tracking-tight'
                                    }
                                >
                                    {group.label}
                                </h2>
                            </div>

                            <div
                                className="h-px flex-1 bg-slate-200 dark:bg-zinc-800"
                                aria-hidden="true"
                            />

                            <span className="text-xs font-mono text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
                                {countLabel}
                            </span>
                        </div>

                        {renderGroupContent(group.items, group)}
                    </section>
                );
            })}
        </div>
    );
}
