import React from 'react';
import type { EventoAlcance } from '../hooks/useCalendarioEvents';

interface EventoAlcanceMenuProps {
    showCarrera: boolean;
    canCreateCoordinacion: boolean;
    canPublishInstituto: boolean;
    canAssignDocentes?: boolean;
    onSelect: (alcance: EventoAlcance) => void;
    className?: string;
    style?: React.CSSProperties;
}

export const EventoAlcanceMenu: React.FC<EventoAlcanceMenuProps> = ({
    showCarrera,
    canCreateCoordinacion,
    canPublishInstituto,
    canAssignDocentes = false,
    onSelect,
    className = '',
    style,
}) => {
    const items: Array<{
        alcance: EventoAlcance;
        label: string;
        desc: string;
        dotClass: string;
    }> = [];

    if (canPublishInstituto) {
        items.push({
            alcance: 'instituto',
            label: 'Todo el instituto',
            desc: 'Visible para todo el ISTPET',
            dotClass: 'bg-emerald-600',
        });
    }

    if (canCreateCoordinacion) {
        items.push({
            alcance: 'coordinacion',
            label: canPublishInstituto ? 'Coordinadores de carrera' : 'Gestión de coordinación',
            desc: canPublishInstituto
                ? 'Plazo o directriz para coordinadores (oculto a docentes)'
                : 'Visible para coordinación y Coordinación Académica',
            dotClass: 'bg-amber-500',
        });
    }

    if (showCarrera) {
        items.push({
            alcance: 'carrera',
            label: 'Toda la carrera',
            desc: 'Visible para docentes y coordinación de carrera',
            dotClass: 'bg-[#0070f3]',
        });
    }

    if (canAssignDocentes) {
        items.push({
            alcance: 'docente',
            label: 'Docentes específicos',
            desc: 'Asignación directa a uno o más docentes',
            dotClass: 'bg-violet-500',
        });
    }

    if (items.length === 0) return null;

    return (
        <div
            role="menu"
            style={style}
            className={`w-76 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl py-1.5 z-50 ${className}`.trim()}
        >
            {items.map((item, idx) => (
                <button
                    key={item.alcance}
                    type="button"
                    role="menuitem"
                    onClick={() => onSelect(item.alcance)}
                    className={`w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        idx > 0 ? 'border-t border-slate-100 dark:border-zinc-800' : ''
                    }`}
                >
                    <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${item.dotClass}`} />
                        {item.label}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 pl-4">
                        {item.desc}
                    </span>
                </button>
            ))}
        </div>
    );
};
