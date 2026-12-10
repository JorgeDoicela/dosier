import React, { useState, useRef, useEffect } from 'react';
import type { View } from 'react-big-calendar';
import { Calendar as CalendarIcon, Layers, FileText, Plus, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import type { CalendarViewMode } from '../types/calendarioTypes';
import type { CalendarioCarrera } from '../../../services/calendarioService';
import type { EventoAlcance } from '../hooks/useCalendarioEvents';
import { EventoAlcanceMenu } from './EventoAlcanceMenu';

interface CalendarioHeaderProps {
    viewMode: CalendarViewMode;
    setViewMode: (mode: CalendarViewMode) => void;
    view: View;
    setView: (view: View) => void;
    handleNavigateClick: (action: 'PREV' | 'NEXT' | 'TODAY') => void;
    getLabelFecha: () => string;
    handleNewEventClick: (alcance?: EventoAlcance) => void;
    carrerasUsuario?: CalendarioCarrera[];
    selectedCarreraId?: number | null;
    setSelectedCarreraId?: (id: number | null) => void;
    canPublishInstituto?: boolean;
    canCreateCoordinacion?: boolean;
    showPeaActivity?: boolean;
    setShowPeaActivity?: (v: boolean) => void;
    peaActivityCount?: number;
}

export const CalendarioHeader: React.FC<CalendarioHeaderProps> = ({
    viewMode,
    setViewMode,
    view,
    setView,
    handleNavigateClick,
    getLabelFecha,
    handleNewEventClick,
    carrerasUsuario = [],
    selectedCarreraId = null,
    setSelectedCarreraId,
    canPublishInstituto = false,
    canCreateCoordinacion = false,
    showPeaActivity = false,
    setShowPeaActivity,
    peaActivityCount = 0,
}) => {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    const availableScopes: EventoAlcance[] = [];
    if (carrerasUsuario.length > 0) availableScopes.push('carrera');
    if (canCreateCoordinacion) availableScopes.push('coordinacion');
    if (canPublishInstituto) availableScopes.push('instituto');
    const hasMultipleScopes = availableScopes.length > 1;

    useEffect(() => {
        if (!isMenuOpen) return;
        const onOutsideClick = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setIsMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', onOutsideClick);
        return () => document.removeEventListener('mousedown', onOutsideClick);
    }, [isMenuOpen]);
    return (
        <div className="flex flex-col gap-3">
            {/* Fila 1: Riel de pestañas plano + Filtro de carrera y acción principal */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-zinc-800">
                <nav className="-mb-px flex items-center gap-6 shrink-0 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Modo de vista">
                    <button
                        type="button"
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
                            viewMode === 'calendar'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                        onClick={() => setViewMode('calendar')}
                    >
                        <CalendarIcon size={14} />
                        <span>Calendario</span>
                    </button>
                    <button
                        type="button"
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
                            viewMode === 'kanban'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                        onClick={() => setViewMode('kanban')}
                    >
                        <Layers size={14} />
                        <span>Tablero Kanban</span>
                    </button>
                    <button
                        type="button"
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
                            viewMode === 'inbox'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                        onClick={() => setViewMode('inbox')}
                    >
                        <FileText size={14} />
                        <span>Bandeja de Notas</span>
                    </button>
                </nav>

                <div className="flex items-center gap-2.5 pb-2 shrink-0">
                    {carrerasUsuario.length > 1 && setSelectedCarreraId && viewMode !== 'inbox' && (
                        <select
                            value={selectedCarreraId ?? ''}
                            onChange={(e) => setSelectedCarreraId(e.target.value ? Number(e.target.value) : null)}
                            aria-label="Filtrar por carrera"
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0070f3] cursor-pointer max-w-[220px]"
                        >
                            <option value="">Todas mis carreras</option>
                            {carrerasUsuario.map((c) => (
                                <option key={c.id_carrera} value={c.id_carrera}>
                                    {c.nombre}
                                </option>
                            ))}
                        </select>
                    )}

                    {viewMode === 'inbox' ? (
                        <button
                            type="button"
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-all cursor-pointer shadow-xs whitespace-nowrap"
                            onClick={() => {
                                const floatingTrigger = document.querySelector('.sticky-floating-trigger-btn') as HTMLElement;
                                if (floatingTrigger) floatingTrigger.click();
                            }}
                        >
                            <Plus size={14} />
                            <span>Añadir Nota</span>
                        </button>
                    ) : hasMultipleScopes ? (
                        <div className="relative" ref={menuRef}>
                            <button
                                type="button"
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-all cursor-pointer shadow-xs whitespace-nowrap"
                                onClick={() => setIsMenuOpen((prev) => !prev)}
                                aria-expanded={isMenuOpen}
                                aria-haspopup="menu"
                            >
                                <Plus size={14} />
                                <span>Nuevo evento</span>
                                <ChevronDown size={13} className={`transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {isMenuOpen && (
                                <EventoAlcanceMenu
                                    showCarrera={carrerasUsuario.length > 0}
                                    canCreateCoordinacion={canCreateCoordinacion}
                                    canPublishInstituto={canPublishInstituto}
                                    className="absolute right-0 mt-2"
                                    onSelect={(alcance) => {
                                        setIsMenuOpen(false);
                                        handleNewEventClick(alcance);
                                    }}
                                />
                            )}
                        </div>
                    ) : (
                        <button
                            type="button"
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-all cursor-pointer shadow-xs whitespace-nowrap"
                            onClick={() => handleNewEventClick(availableScopes[0] ?? 'carrera')}
                        >
                            <Plus size={14} />
                            <span>Nuevo evento</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Fila 2: Controles temporales exclusivos del modo Calendario */}
            {viewMode === 'calendar' && (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Navegador Temporal Plano */}
                        <div className="inline-flex items-center border border-slate-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-zinc-900 overflow-hidden shadow-2xs">
                            <button
                                type="button"
                                onClick={() => handleNavigateClick('PREV')}
                                className="px-2.5 py-1.5 text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer border-r border-slate-200 dark:border-zinc-800 flex items-center justify-center"
                                title="Anterior"
                            >
                                <ChevronLeft size={14} />
                            </button>
                            <span className="text-xs font-semibold px-3 py-1 text-slate-800 dark:text-zinc-200 font-sans select-none min-w-[120px] text-center">
                                {getLabelFecha()}
                            </span>
                            <button
                                type="button"
                                onClick={() => handleNavigateClick('NEXT')}
                                className="px-2.5 py-1.5 text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer border-l border-r border-slate-200 dark:border-zinc-800 flex items-center justify-center"
                                title="Siguiente"
                            >
                                <ChevronRight size={14} />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleNavigateClick('TODAY')}
                                className="px-3 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            >
                                Hoy
                            </button>
                        </div>

                        {/* Selector Sub-vistas Plano */}
                        <div className="inline-flex items-center gap-1.5">
                            {(['agenda', 'month', 'week', 'day'] as const).map(v => (
                                <button
                                    key={v}
                                    type="button"
                                    className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                                        view === v
                                            ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 font-medium'
                                    }`}
                                    onClick={() => setView(v)}
                                >
                                    {v === 'agenda' ? 'Agenda' : v === 'month' ? 'Mes' : v === 'week' ? 'Semana' : 'Día'}
                                </button>
                            ))}
                        </div>
                    </div>

                    {setShowPeaActivity && peaActivityCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setShowPeaActivity(!showPeaActivity)}
                            title="Mostrar u ocultar el registro automático de actividad por fecha de modificación de PEAs"
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                                showPeaActivity
                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100 font-semibold'
                                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 font-medium'
                            }`}
                        >
                            <span className={`w-1.5 h-1.5 rounded-full ${showPeaActivity ? 'bg-amber-400' : 'bg-slate-400'}`} />
                            <span>Actividad PEA</span>
                            <span className="font-mono text-[11px] opacity-75">{peaActivityCount}</span>
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};
