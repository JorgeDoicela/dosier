import React from 'react';

export type SurfaceCardPadding = 'none' | 'sm' | 'md' | 'lg';
export type SurfaceCardVariant = 'default' | 'subtle' | 'dashed';
export type SurfaceCardElement = 'div' | 'section' | 'article' | 'aside';

export interface SurfaceCardProps extends React.HTMLAttributes<HTMLElement> {
    as?: SurfaceCardElement;
    padding?: SurfaceCardPadding;
    variant?: SurfaceCardVariant;
    interactive?: boolean;
    divided?: boolean;
    children: React.ReactNode;
}

export const SURFACE_CARD_BASE_CLASS =
    'rounded-xl border transition-colors';

const VARIANT_CLASSES: Record<SurfaceCardVariant, string> = {
    default: 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950',
    subtle: 'border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900',
    dashed: 'border-dashed border-slate-300 dark:border-zinc-800 bg-white dark:bg-zinc-950',
};

const PADDING_CLASSES: Record<SurfaceCardPadding, string> = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-5 sm:p-6',
};

const INTERACTIVE_CLASSES =
    'hover:border-[#0070f3] dark:hover:border-blue-500 hover:shadow-sm transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0070f3] focus:ring-offset-2 dark:focus:ring-offset-zinc-950';

const DIVIDED_CLASSES =
    'divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden';

export const SurfaceCard: React.FC<SurfaceCardProps> = ({
    as: Component = 'div',
    padding = 'md',
    variant = 'default',
    interactive = false,
    divided = false,
    className = '',
    onClick,
    onKeyDown,
    role,
    tabIndex,
    children,
    ...rest
}) => {
    const isClickable = interactive && typeof onClick === 'function';

    const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
        if (onKeyDown) {
            onKeyDown(e);
        }
        if (isClickable && !e.defaultPrevented && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick(e as unknown as React.MouseEvent<HTMLElement>);
        }
    };

    const classes = [
        SURFACE_CARD_BASE_CLASS,
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        interactive ? INTERACTIVE_CLASSES : '',
        divided ? DIVIDED_CLASSES : '',
        className,
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <Component
            className={classes}
            onClick={onClick}
            onKeyDown={isClickable ? handleKeyDown : onKeyDown}
            role={role ?? (isClickable ? 'button' : undefined)}
            tabIndex={tabIndex ?? (isClickable ? 0 : undefined)}
            {...rest}
        >
            {children}
        </Component>
    );
};

export default SurfaceCard;
