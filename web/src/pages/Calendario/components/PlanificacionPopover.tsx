import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';
import { format, addDays } from 'date-fns';
import { GeistDatePicker } from '../../../components/Common/GeistDatePicker';
import type { CalendarioCarrera } from '../../../services/calendarioService';
import type { EventoAlcance } from '../hooks/useCalendarioEvents';
import type { PlanificandoState } from '../types/calendarioTypes';
import './KanbanView.css';

const toISODate = (val?: string) => {
    if (!val) return '';
    const clean = val.trim();
    if (clean.includes('/')) {
        const [d, m, y] = clean.split('/');
        if (d && m && y) return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    return clean;
};

export interface PlanificacionOptions {
    alcance: EventoAlcance;
    idCarrera: number | null;
}

interface PlanificacionPopoverProps {
    planificando: PlanificandoState | null;
    onClose: () => void;
    handleConfirmPlanificacion: (
        fechaElegida: string,
        tituloEditado?: string,
        options?: PlanificacionOptions
    ) => void;
    carrerasUsuario?: CalendarioCarrera[];
    selectedCarreraId?: number | null;
    canCreateCoordinacion?: boolean;
    canPublishInstituto?: boolean;
}

export const PlanificacionPopover: React.FC<PlanificacionPopoverProps> = ({
    planificando,
    onClose,
    handleConfirmPlanificacion,
    carrerasUsuario = [],
    selectedCarreraId = null,
    canCreateCoordinacion = false,
    canPublishInstituto = false,
}) => {
    const [titulo, setTitulo] = useState('');
    const [alcance, setAlcance] = useState<EventoAlcance>('carrera');
    const [idCarrera, setIdCarrera] = useState<number | null>(null);

    const availableScopes: EventoAlcance[] = [];
    if (carrerasUsuario.length > 0) availableScopes.push('carrera');
    if (canCreateCoordinacion) availableScopes.push('coordinacion');
    if (canPublishInstituto) availableScopes.push('instituto');

    useEffect(() => {
        if (!planificando) return;
        setTitulo(planificando.note?.titulo || '');
        const defaultScope: EventoAlcance = canCreateCoordinacion
            ? 'coordinacion'
            : carrerasUsuario.length > 0
                ? 'carrera'
                : 'instituto';
        setAlcance(defaultScope);
        setIdCarrera(
            defaultScope === 'coordinacion' && canPublishInstituto
                ? (selectedCarreraId ?? null)
                : (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null)
        );
    }, [planificando, canCreateCoordinacion, canPublishInstituto, carrerasUsuario, selectedCarreraId]);

    useEffect(() => {
        if (!planificando) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [planificando, onClose]);

    if (!planificando) return null;

    const needsCarrera = alcance === 'carrera' || (alcance === 'coordinacion' && carrerasUsuario.length > 0);
    const resolvedCarreraId = alcance === 'instituto'
        ? null
        : (alcance === 'carrera' ? (idCarrera ?? carrerasUsuario[0]?.id_carrera ?? null) : idCarrera);

    const handleSelectFecha = (fecha: string) => {
        if (!fecha) return;
        handleConfirmPlanificacion(fecha, titulo, {
            alcance,
            idCarrera: resolvedCarreraId,
        });
    };

    const hoyIso = format(new Date(), 'yyyy-MM-dd');
    const defaultConfirmFecha = planificando.initialFecha || hoyIso;

    const popoverWidth = 316;
    const popoverHeight = 460;
    const left = Math.max(16, Math.min(planificando.anchorPos.x - popoverWidth / 2, window.innerWidth - popoverWidth - 16));
    const top = Math.max(16, Math.min(planificando.anchorPos.y, window.innerHeight - popoverHeight - 16));

    return createPortal(
        <>
            <div
                className="kanban-popover-backdrop"
                onClick={onClose}
            />
            <div
                className="kanban-popover-planificacion kanban-popover-card animate-slide-up bg-white dark:bg-zinc-950"
                style={{
                    left: `${left}px`,
                    top: `${top}px`,
                    width: `${popoverWidth}px`,
                }}
            >
                <div className="kanban-popover-header">
                    <Clock size={14} />
                    <span>{planificando.initialFecha ? 'Confirmar alcance y fecha' : 'Planificar actividad'}</span>
                    <button type="button" onClick={onClose} className="kanban-popover-close" aria-label="Cerrar">
                        <X size={14} />
                    </button>
                </div>

                <div className="kanban-popover-title-wrapper">
                    <label className="kanban-popover-label">Título de la tarea:</label>
                    <input
                        type="text"
                        value={titulo}
                        onChange={(e) => setTitulo(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSelectFecha(defaultConfirmFecha);
                            }
                        }}
                        className="kanban-popover-title-input"
                        placeholder="Título de la tarea..."
                        autoFocus
                    />
                </div>

                {availableScopes.length > 1 && (
                    <div className="space-y-1.5 mb-2.5">
                        <label className="kanban-popover-label">Nivel de alcance:</label>
                        <div className="flex flex-wrap gap-1.5">
                            {availableScopes.map((sc) => (
                                <button
                                    key={sc}
                                    type="button"
                                    onClick={() => {
                                        setAlcance(sc);
                                        if (sc === 'instituto') {
                                            setIdCarrera(null);
                                        } else if (sc === 'carrera' && !idCarrera && carrerasUsuario.length > 0) {
                                            setIdCarrera(selectedCarreraId ?? carrerasUsuario[0].id_carrera);
                                        }
                                    }}
                                    className={`px-2 py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                                        alcance === sc
                                            ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 font-medium'
                                    }`}
                                >
                                    {sc === 'carrera' ? 'Toda la carrera' : sc === 'coordinacion' ? 'Coordinación' : 'Todo el instituto'}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {needsCarrera && carrerasUsuario.length > 0 && (
                    <div className="space-y-1 mb-2.5">
                        <label className="kanban-popover-label">Carrera:</label>
                        {carrerasUsuario.length === 1 && !(alcance === 'coordinacion' && canPublishInstituto) ? (
                            <div className="text-xs font-medium text-slate-700 dark:text-zinc-300 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                                {carrerasUsuario[0].nombre}
                            </div>
                        ) : (
                            <select
                                value={resolvedCarreraId ?? ''}
                                onChange={(e) => setIdCarrera(e.target.value ? Number(e.target.value) : null)}
                                className="w-full text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-[#0070f3]"
                            >
                                {alcance === 'coordinacion' && canPublishInstituto && (
                                    <option value="">Sin carrera específica</option>
                                )}
                                {carrerasUsuario.map((c) => (
                                    <option key={c.id_carrera} value={c.id_carrera}>
                                        {c.nombre}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>
                )}

                {planificando.initialFecha ? (
                    <div className="mb-2.5">
                        <button
                            type="button"
                            onClick={() => handleSelectFecha(planificando.initialFecha!)}
                            className="w-full py-2 px-3 rounded-lg bg-[#0070f3] hover:bg-blue-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Planificar para el {planificando.initialFecha}
                        </button>
                    </div>
                ) : (
                    <div className="kanban-popover-opciones">
                        {[
                            { label: 'Hoy', fecha: hoyIso },
                            { label: 'Mañana', fecha: format(addDays(new Date(), 1), 'yyyy-MM-dd') },
                            { label: 'En 3 días', fecha: format(addDays(new Date(), 3), 'yyyy-MM-dd') },
                            { label: 'En 7 días', fecha: format(addDays(new Date(), 7), 'yyyy-MM-dd') },
                        ].map(op => (
                            <button
                                key={op.label}
                                type="button"
                                className="kanban-popover-opcion"
                                onClick={() => handleSelectFecha(op.fecha)}
                            >
                                {op.label}
                            </button>
                        ))}
                    </div>
                )}

                <div className="kanban-popover-custom space-y-1.5">
                    <label className="kanban-popover-label">
                        {planificando.initialFecha ? 'O cambiar fecha:' : 'O elige una fecha:'}
                    </label>
                    <GeistDatePicker
                        inputReadOnly
                        placeholder="Seleccionar fecha..."
                        onChange={(newVal) => {
                            const iso = toISODate(newVal);
                            if (iso) handleSelectFecha(iso);
                        }}
                    />
                </div>
            </div>
        </>,
        document.body
    );
};
