import React, { useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    updateEvento,
    buildPayload,
} from '../../../services/calendarioService';
import type { CalendarEventExtended, CalendarViewMode } from '../types/calendarioTypes';

interface UseKanbanOrchestrationOptions {
    eventos: CalendarEventExtended[];
    setEventos: React.Dispatch<React.SetStateAction<CalendarEventExtended[]>>;
    fetchEventos: (date: Date) => void;
    currentDate: Date;
}

export const useKanbanOrchestration = ({
    eventos,
    setEventos,
    fetchEventos,
    currentDate,
}: UseKanbanOrchestrationOptions) => {
    const [searchParams, setSearchParams] = useSearchParams();
    const urlViewMode = searchParams.get('view') as CalendarViewMode;
    const viewMode: CalendarViewMode = (urlViewMode === 'calendar' || urlViewMode === 'kanban') ? urlViewMode : 'calendar';

    const setViewMode = (mode: CalendarViewMode) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('view', mode);
            return next;
        }, { replace: true });
    };

    const [draggingUuid, setDraggingUuid] = useState<string | null>(null);
    const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

    const createDragGhost = (e: React.DragEvent) => {
        try {
            const target = e.currentTarget as HTMLElement;
            const rect = target.getBoundingClientRect();
            const clone = target.cloneNode(true) as HTMLElement;

            clone.classList.remove('dragging');
            clone.style.position = 'fixed';
            clone.style.top = `${rect.top}px`;
            clone.style.left = `${rect.left}px`;
            clone.style.width = `${rect.width}px`;
            clone.style.boxSizing = 'border-box';
            clone.style.transform = 'rotate(2deg) scale(1.02)';
            clone.style.transformOrigin = 'center center';
            clone.style.boxShadow = '0 30px 60px rgba(0, 0, 0, 0.18), 0 15px 30px rgba(0, 0, 0, 0.12)';
            clone.style.opacity = '1';
            clone.style.pointerEvents = 'none';
            clone.style.zIndex = '999999';

            document.body.appendChild(clone);
            const offsetX = e.clientX - rect.left;
            const offsetY = e.clientY - rect.top;
            e.dataTransfer.setDragImage(clone, offsetX, offsetY);

            setTimeout(() => {
                if (document.body.contains(clone)) {
                    document.body.removeChild(clone);
                }
            }, 0);
        } catch (err) {
            console.error('Error creating drag ghost:', err);
        }
    };

    const handleDragStart = (e: React.DragEvent, uuid: string) => {
        document.body.classList.add('body-dragging-active');
        e.dataTransfer.setData('dosier/kanban-event', uuid);
        e.dataTransfer.setData('text/plain', uuid);
        e.dataTransfer.effectAllowed = 'move';
        createDragGhost(e);
        setTimeout(() => {
            setDraggingUuid(uuid);
        }, 0);
    };

    const handleGlobalDragEnd = useCallback(() => {
        setDraggingUuid(null);
        setDragOverColumn(null);
        document.body.classList.remove('body-dragging-active');
    }, []);

    React.useEffect(() => {
        const handleWindowDragEnd = () => {
            handleGlobalDragEnd();
        };
        window.addEventListener('dragend', handleWindowDragEnd);
        return () => window.removeEventListener('dragend', handleWindowDragEnd);
    }, [handleGlobalDragEnd]);

    const handleDragOver = (e: React.DragEvent, columnId: string) => {
        e.preventDefault();
        if (dragOverColumn !== columnId) {
            setDragOverColumn(columnId);
        }
    };

    const handleDrop = async (e: React.DragEvent, targetEstado: string) => {
        e.preventDefault();
        setDragOverColumn(null);
        handleGlobalDragEnd();

        const uuid = e.dataTransfer.getData('dosier/kanban-event') || e.dataTransfer.getData('text/plain') || draggingUuid;
        setDraggingUuid(null);
        if (!uuid) return;

        const eventFound = eventos.find(ev => ev.resource.uuid === uuid);
        if (!eventFound) return;

        const ev = eventFound.resource;
        const canMove = ev.tipo_entidad_origen === 'CALENDARIO_NORMATIVO' && Boolean(ev.puede_gestionar);

        if (!canMove) {
            return;
        }

        if (ev.estado === targetEstado) return;

        const payload = buildPayload({
            titulo: ev.titulo,
            descripcion: ev.descripcion || '',
            tipo: ev.subcategoria || 'Tarea',
            fechaInicio: ev.fecha_inicio,
            fechaFin: ev.fecha_fin || ev.fecha_inicio,
            esTodoElDia: ev.es_todo_el_dia,
            colorHex: ev.color_hex || '#3B82F6',
            esPrivado: ev.es_privado,
            prioridad: ev.prioridad,
            estado: targetEstado,
            alertaDias: ev.alerta_dias ?? '',
            recurrenciaAnual: ev.recurrencia_anual ?? false,
            urlAccion: ev.url_accion,
            rolesVisibles: ev.roles_visibles ?? null,
            idCarrera: ev.id_carrera ?? null,
            idEventoPadre: ev.id_evento_padre ?? null,
            idPeriodo: ev.id_periodo ?? null,
            codigoPlantilla: ev.codigo_plantilla ?? null,
            alcance: ev.alcance ?? null,
            destinatarios: ev.destinatarios?.map(d => ({
                id_carrera: d.id_carrera,
                id_docente_sigafi: d.id_docente_sigafi,
                fecha_limite_propia: d.fecha_limite_propia,
            })) ?? null,
        });

        // Actualización Optimista
        setEventos(prev => prev.map(item => {
            if (item.resource.uuid === uuid) {
                return {
                    ...item,
                    resource: {
                        ...item.resource,
                        estado: targetEstado
                    }
                };
            }
            return item;
        }));

        updateEvento(uuid, payload).then(() => {
            fetchEventos(currentDate);
        }).catch(err => {
            console.error('Error al actualizar estado del evento en Kanban:', err);
            fetchEventos(currentDate);
        });
    };

    return {
        viewMode,
        setViewMode,
        draggingUuid,
        setDraggingUuid,
        dragOverColumn,
        setDragOverColumn,
        handleDragStart,
        handleGlobalDragEnd,
        handleDragOver,
        handleDrop,
    };
};
