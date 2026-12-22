import React from 'react';
import { ChevronRight } from 'lucide-react';
import { format, startOfDay, differenceInCalendarDays } from 'date-fns';
import { es } from 'date-fns/locale';
import { type EventoCalendario } from '../../../services/calendarioService';
import type { Event as BigCalendarEvent } from 'react-big-calendar';
import './CalendarioSidebar.css';

export interface CalendarEventExtended extends BigCalendarEvent {
    resource: EventoCalendario;
}

interface CalendarioSidebarProps {
    proximosEventos: CalendarEventExtended[];
    setSelectedEvent: (ev: EventoCalendario) => void;
}

export const CalendarioSidebar: React.FC<CalendarioSidebarProps> = ({
    proximosEventos,
    setSelectedEvent,
}) => {
    const hoy = startOfDay(new Date());

    return (
        <aside className="calendario-sidebar" aria-label="Panel lateral de calendario">
            <div className="sidebar-section proximos-section">
                <h3>Próximos Eventos</h3>
                {proximosEventos.length === 0 ? (
                    <p className="proximos-empty">Sin eventos próximos</p>
                ) : (
                    <div className="proximos-lista">
                        {proximosEventos.map(ev => {
                            const r = ev.resource;
                            const targetDate = (ev.end as Date) || (ev.start as Date);
                            const diffDias = differenceInCalendarDays(startOfDay(targetDate), hoy);
                            const etiquetaFecha =
                                diffDias === 0
                                    ? 'Hoy'
                                    : diffDias > 0 && diffDias <= 5
                                        ? `En ${diffDias}d · ${format(targetDate, 'd MMM', { locale: es })}`
                                        : format(targetDate, 'd MMM', { locale: es });

                            return (
                                <button
                                    key={r.uuid}
                                    type="button"
                                    className="proximo-item"
                                    style={{ '--ev-color': r.color_hex || '#0070f3' } as React.CSSProperties}
                                    onClick={() => setSelectedEvent(r)}
                                >
                                    <span className="proximo-dot" />
                                    <div className="proximo-info">
                                        <span className="proximo-titulo">{r.titulo}</span>
                                        <span className="proximo-fecha">
                                            {etiquetaFecha}
                                            {r.nombre_plantilla ? ` · ${r.nombre_plantilla}` : ''}
                                        </span>
                                    </div>
                                    <ChevronRight size={12} className="proximo-arrow" />
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </aside>
    );
};
