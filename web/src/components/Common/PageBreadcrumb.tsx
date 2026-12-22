import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
    /** Etiqueta visible del nivel jerárquico */
    label: string;
    /** Ruta de React Router para navegación SPA */
    to?: string;
    /** Manejador personalizado si la navegación depende de una acción o estado */
    onClick?: () => void;
    /** Aplica tipografía monoespaciada (ej. códigos institucionales o identificadores) */
    mono?: boolean;
}

export type PageBreadcrumbSize = 'md' | 'sm';

export interface PageBreadcrumbProps {
    /** Lista ordenada de niveles desde el módulo padre hasta la vista actual */
    items: BreadcrumbItem[];
    /** Muestra el botón de retorno directo a la izquierda del rastro (por defecto: true) */
    showBackButton?: boolean;
    /** Ruta explícita del botón de retorno; por defecto usa el ancestro navegable más cercano */
    backTo?: string;
    /** Acción explícita del botón de retorno (tiene prioridad sobre backTo) */
    onBack?: () => void;
    /** Etiqueta accesible y tooltip del botón de retorno */
    backLabel?: string;
    /** Escala visual: 'md' para cabeceras de página (estándar) o 'sm' para barras compactas */
    size?: PageBreadcrumbSize;
    /** Etiqueta accesible del elemento <nav> */
    ariaLabel?: string;
    /** Clases adicionales para el contenedor <nav> */
    className?: string;
}

const SIZE_CONFIG: Record<
    PageBreadcrumbSize,
    {
        navGap: string;
        backButton: string;
        backIcon: number;
        listGap: string;
        text: string;
        chevron: number;
    }
> = {
    md: {
        navGap: 'gap-2.5',
        backButton: 'p-1.5 -ml-1.5 rounded-md',
        backIcon: 17,
        listGap: 'gap-2',
        text: 'text-sm sm:text-[15px] leading-snug',
        chevron: 15,
    },
    sm: {
        navGap: 'gap-2',
        backButton: 'p-1 -ml-1 rounded-md',
        backIcon: 15,
        listGap: 'gap-1.5',
        text: 'text-[13px] sm:text-sm leading-snug',
        chevron: 14,
    },
};

export const PageBreadcrumb: React.FC<PageBreadcrumbProps> = ({
    items,
    showBackButton = true,
    backTo,
    onBack,
    backLabel,
    size = 'md',
    ariaLabel = 'Ruta de navegación',
    className = '',
}) => {
    if (!items || items.length === 0) {
        return null;
    }

    const styles = SIZE_CONFIG[size];

    // Resuelve el ancestro navegable más cercano (excluyendo la página actual si hay más de un nivel)
    const ancestors = items.length > 1 ? items.slice(0, -1) : items;
    const nearestNavigableAncestor = [...ancestors]
        .reverse()
        .find((item) => Boolean(item.to || item.onClick));

    const resolvedBackAction = onBack ?? (!backTo ? nearestNavigableAncestor?.onClick : undefined);
    const resolvedBackTo = onBack ? undefined : (backTo ?? nearestNavigableAncestor?.to);
    const resolvedBackLabel =
        backLabel ??
        (nearestNavigableAncestor ? `Volver a ${nearestNavigableAncestor.label}` : 'Volver');

    const hasBackControl = showBackButton && Boolean(resolvedBackAction || resolvedBackTo);

    const backControlClasses = `group inline-flex items-center justify-center shrink-0 bg-transparent border-0 text-text-dim hover:text-text-main hover:bg-surface-hover transition-colors duration-150 cursor-pointer no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070f3]/40 ${styles.backButton}`;

    const linkClasses =
        'font-medium text-text-dim hover:text-text-main transition-colors duration-150 cursor-pointer no-underline bg-transparent border-0 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070f3]/40 rounded-xs';

    return (
        <nav
            aria-label={ariaLabel}
            className={`flex items-center flex-wrap ${styles.navGap} ${styles.text} text-text-dim select-none ${className}`.trim()}
        >
            {hasBackControl && (
                resolvedBackAction ? (
                    <button
                        type="button"
                        onClick={resolvedBackAction}
                        title={resolvedBackLabel}
                        aria-label={resolvedBackLabel}
                        className={backControlClasses}
                    >
                        <ArrowLeft
                            size={styles.backIcon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="transition-transform duration-150 group-hover:-translate-x-0.5"
                        />
                    </button>
                ) : (
                    <Link
                        to={resolvedBackTo!}
                        title={resolvedBackLabel}
                        aria-label={resolvedBackLabel}
                        className={backControlClasses}
                    >
                        <ArrowLeft
                            size={styles.backIcon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="transition-transform duration-150 group-hover:-translate-x-0.5"
                        />
                    </Link>
                )
            )}

            <ol className={`flex items-center flex-wrap ${styles.listGap} min-w-0 m-0 p-0 list-none`}>
                {items.map((item, index) => {
                    const isLast = index === items.length - 1;
                    const monoClass = item.mono ? 'font-mono tracking-tight' : '';

                    return (
                        <li
                            key={`${item.label}-${index}`}
                            className="inline-flex items-center gap-2 min-w-0"
                        >
                            {index > 0 && (
                                <ChevronRight
                                    size={styles.chevron}
                                    strokeWidth={2}
                                    aria-hidden="true"
                                    className="opacity-50 shrink-0"
                                />
                            )}

                            {isLast ? (
                                <span
                                    aria-current="page"
                                    className={`font-semibold text-text-main ${monoClass}`.trim()}
                                >
                                    {item.label}
                                </span>
                            ) : item.to ? (
                                <Link
                                    to={item.to}
                                    className={`${linkClasses} ${monoClass}`.trim()}
                                >
                                    {item.label}
                                </Link>
                            ) : item.onClick ? (
                                <button
                                    type="button"
                                    onClick={item.onClick}
                                    className={`${linkClasses} ${monoClass}`.trim()}
                                >
                                    {item.label}
                                </button>
                            ) : (
                                <span
                                    className={`font-medium text-text-dim ${monoClass}`.trim()}
                                >
                                    {item.label}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
};

export default PageBreadcrumb;
