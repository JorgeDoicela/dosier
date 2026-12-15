import React from 'react';
import { ChevronRight } from 'lucide-react';
import { format, startOfDay } from 'date-fns';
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
                            const esMismo = format(ev.start as Date, 'yyyy-MM-dd') === format(hoy, 'yyyy-MM-dd');
                            return (
                                <button
                                    key={r.uuid}
                                    className="proximo-item"
                                    style={{ '--ev-color': r.color_hex || '#6B7280' } as React.CSSProperties}
                                    onClick={() => setSelectedEvent(r)}
                                >
                                    <span className="proximo-dot" />
                                    <div className="proximo-info">
                                        <span className="proximo-titulo">{r.titulo}</span>
                                        <span className="proximo-fecha">
                                            {esMismo ? 'Hoy' : format(ev.start as Date, 'd MMM', { locale: es })}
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
