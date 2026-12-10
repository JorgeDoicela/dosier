import React, { useState, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
    devolverAInbox,
    updateEvento,
    buildPayload,
    type CalendarioCarrera,
} from '../../../services/calendarioService';
import { useNotifications } from '../../../api/NotificationsContext';
import type { EventoAlcance } from './useCalendarioEvents';
import type { PlanificacionOptions } from '../components/PlanificacionPopover';
import type { CalendarEventExtended, Evento, PlanificandoState, CalendarViewMode } from '../types/calendarioTypes';

interface UseKanbanOrchestrationOptions {
    eventos: CalendarEventExtended[];
    setEventos: React.Dispatch<React.SetStateAction<CalendarEventExtended[]>>;
    stickyNotes: Evento[];
    setStickyNotes: React.Dispatch<React.SetStateAction<Evento[]>>;
    fetchStickyNotes: () => void;
    fetchEventos: (date: Date) => void;
    currentDate: Date;
    handleGlobalDragEndFromNotes?: () => void;
    canCreateCoordinacion?: boolean;
    canPublishInstituto?: boolean;
    carrerasUsuario?: CalendarioCarrera[];
    selectedCarreraId?: number | null;
}

export const useKanbanOrchestration = ({
    eventos,
    setEventos,
    stickyNotes,
    setStickyNotes,
    fetchStickyNotes,
    fetchEventos,
    currentDate,
    handleGlobalDragEndFromNotes,
    canCreateCoordinacion = false,
    canPublishInstituto = false,
    carrerasUsuario = [],
    selectedCarreraId = null,
}: UseKanbanOrchestrationOptions) => {
    const { showToast } = useNotifications();
    const [searchParams, setSearchParams] = useSearchParams();
    const urlViewMode = searchParams.get('view') as CalendarViewMode;
    const viewMode = (urlViewMode === 'calendar' || urlViewMode === 'kanban' || urlViewMode === 'inbox') ? urlViewMode : 'calendar';

    const setViewMode = (mode: CalendarViewMode) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('view', mode);
            return next;
        }, { replace: true });
    };

    const [draggingUuid, setDraggingUuid] = useState<string | null>(null);
    const [draggingType, setDraggingType] = useState<'note' | 'kanban' | null>(null);
    const [draggingCanReturnToInbox, setDraggingCanReturnToInbox] = useState(false);
    const draggingNoteRef = useRef<Evento | null>(null);
    const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

    const [planificando, setPlanificando] = useState<PlanificandoState | null>(null);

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

    const handleNoteDragStart = (e: React.DragEvent, note: Evento) => {
        document.body.classList.add('body-dragging-active');
        e.dataTransfer.setData('dosier/note', JSON.stringify(note));
        e.dataTransfer.setData('text/plain', note.uuid);
        e.dataTransfer.effectAllowed = 'copyMove';
        createDragGhost(e);
        draggingNoteRef.current = note;
        setTimeout(() => {
            setDraggingUuid(note.uuid);
            setDraggingType('note');
        }, 0);
    };

    const handleDragStart = (e: React.DragEvent, uuid: string) => {
        const draggedEvent = eventos.find(ev => ev.resource.uuid === uuid)?.resource;
        const canReturn = Boolean(draggedEvent?.es_privado && draggedEvent?.puede_gestionar);

        document.body.classList.add('body-dragging-active');
        e.dataTransfer.setData('dosier/kanban-event', uuid);
        e.dataTransfer.setData('text/plain', uuid);
        e.dataTransfer.effectAllowed = 'move';
        createDragGhost(e);
        setTimeout(() => {
            setDraggingUuid(uuid);
            setDraggingType('kanban');
            setDraggingCanReturnToInbox(canReturn);
        }, 0);
    };

    const handleGlobalDragEnd = useCallback(async () => {
        setDraggingUuid(null);
        setDraggingType(null);
        setDraggingCanReturnToInbox(false);
        setDragOverColumn(null);
        document.body.classList.remove('body-dragging-active');
        setTimeout(() => {
            draggingNoteRef.current = null;
        }, 150);
        if (handleGlobalDragEndFromNotes) {
            handleGlobalDragEndFromNotes();
        }
    }, [handleGlobalDragEndFromNotes]);

    React.useEffect(() => {
        const handleWindowDragEnd = () => {
            handleGlobalDragEnd();
        };
        window.addEventListener('dragend', handleWindowDragEnd);
        return () => window.removeEventListener('dragend', handleWindowDragEnd);
    }, [handleGlobalDragEnd]);

    const handleDropNoteOnCalendar = useCallback(async (args: { start: any }) => {
        const note = draggingNoteRef.current;
        if (!note) return;

        const dateObj = args.start instanceof Date ? args.start : new Date(args.start);
        const fechaElegida = format(dateObj, 'yyyy-MM-dd');

        handleGlobalDragEnd();

        const availableScopesCount =
            (carrerasUsuario.length > 0 ? 1 : 0) +
            (canCreateCoordinacion ? 1 : 0) +
            (canPublishInstituto ? 1 : 0);

        if (availableScopesCount === 0) {
            showToast({
                title: 'Sin carrera asignada',
                body: 'Necesitas una carrera asignada en el período activo para planificar actividades en el calendario.',
                type: 'warning',
            });
            return;
        }

        const hasAmbiguousCarrera = !canCreateCoordinacion && !selectedCarreraId && carrerasUsuario.length > 1;
        if (availableScopesCount > 1 || hasAmbiguousCarrera) {
            setPlanificando({
                note,
                targetEstado: 'Pendiente',
                initialFecha: fechaElegida,
                anchorPos: {
                    x: Math.round(window.innerWidth / 2),
                    y: Math.max(80, Math.round(window.innerHeight / 2 - 200)),
                },
            });
            return;
        }

        const singleAlcance: EventoAlcance = canPublishInstituto
            ? 'instituto'
            : canCreateCoordinacion
                ? 'coordinacion'
                : 'carrera';
        const targetEsPrivado = singleAlcance === 'coordinacion';
        const targetIdCarrera = singleAlcance === 'carrera'
            ? (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null)
            : null;
        const targetCategoria = singleAlcance === 'instituto'
            ? 'Normativo'
            : (targetEsPrivado ? 'Coordinacion' : 'Carrera');
        const targetTipo = singleAlcance === 'instituto'
            ? 'Normativo'
            : (targetEsPrivado ? 'Coordinacion' : 'Tarea');
        const targetColor = note.color_hex || (
            singleAlcance === 'instituto' ? '#1E3A8A' : targetEsPrivado ? '#F59E0B' : '#3B82F6'
        );

        // Actualización optimista
        setStickyNotes(prev => prev.filter(n => n.uuid !== note.uuid));
        const newEv: Evento = {
            ...note,
            categoria_global: targetCategoria,
            subcategoria: targetTipo,
            color_hex: targetColor,
            es_privado: targetEsPrivado,
            id_carrera: targetIdCarrera,
            puede_gestionar: true,
            fecha_inicio: fechaElegida,
            fecha_fin: fechaElegida,
            estado: 'Pendiente',
        };
        setEventos(prev => [...prev, { title: note.titulo, start: dateObj, end: dateObj, allDay: true, resource: newEv }]);

        const payload = buildPayload({
            titulo: note.titulo,
            descripcion: note.descripcion || '',
            tipo: targetTipo,
            fechaInicio: fechaElegida,
            fechaFin: fechaElegida,
            esTodoElDia: note.es_todo_el_dia,
            colorHex: targetColor,
            esPrivado: targetEsPrivado,
            prioridad: note.prioridad,
            estado: 'Pendiente',
            alertaDias: note.alerta_dias ?? '',
            recurrenciaAnual: note.recurrencia_anual ?? false,
            urlAccion: note.url_accion,
            notaDetalle: note.nota_detalle,
            idCarrera: targetIdCarrera,
        });

        try {
            await updateEvento(note.uuid, payload);
            fetchStickyNotes();
            fetchEventos(currentDate);
            window.dispatchEvent(new CustomEvent('dosier:note-created'));
        } catch (err) {
            console.error('Error al planificar nota en calendario:', err);
            showToast({
                title: 'No se pudo planificar la nota',
                body: 'Verifica tus permisos o la carrera seleccionada.',
                type: 'error',
            });
            fetchStickyNotes();
            fetchEventos(currentDate);
        }
    }, [fetchStickyNotes, fetchEventos, currentDate, setStickyNotes, setEventos, handleGlobalDragEnd, canCreateCoordinacion, canPublishInstituto, carrerasUsuario, selectedCarreraId, showToast]);

    const dragFromOutsideItem = useCallback(() => {
        return draggingNoteRef.current;
    }, []);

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

        const noteData = e.dataTransfer.getData('dosier/note');
        if (noteData) {
            const hasAnyScope = carrerasUsuario.length > 0 || canCreateCoordinacion || canPublishInstituto;
            if (!hasAnyScope) {
                showToast({
                    title: 'Sin carrera asignada',
                    body: 'Necesitas una carrera asignada en el período activo para planificar actividades.',
                    type: 'warning',
                });
                return;
            }
            try {
                const note: Evento = JSON.parse(noteData);
                const dropRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setPlanificando({
                    note,
                    targetEstado,
                    anchorPos: { x: dropRect.left + dropRect.width / 2, y: dropRect.top + 60 },
                });
            } catch (err) {
                console.error('Error al parsear nota para planificación:', err);
            }
            return;
        }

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

    const handleConfirmPlanificacion = async (
        fechaElegida: string,
        tituloEditado?: string,
        options?: PlanificacionOptions
    ) => {
        if (!planificando || !fechaElegida) return;
        const { note, targetEstado } = planificando;

        const fallbackScope: EventoAlcance = canCreateCoordinacion
            ? 'coordinacion'
            : carrerasUsuario.length > 0
                ? 'carrera'
                : 'instituto';
        const chosenAlcance: EventoAlcance = options?.alcance ?? fallbackScope;
        const targetEsPrivado = chosenAlcance === 'coordinacion' && canCreateCoordinacion;
        const targetIdCarrera = chosenAlcance === 'instituto'
            ? null
            : options !== undefined
                ? options.idCarrera
                : (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null);

        if (chosenAlcance === 'carrera' && !targetIdCarrera) {
            showToast({
                title: 'Selecciona una carrera',
                body: 'Debes indicar una carrera para planificar esta actividad.',
                type: 'warning',
            });
            return;
        }

        setPlanificando(null);

        const finalTitulo = (tituloEditado && tituloEditado.trim()) ? tituloEditado.trim() : note.titulo;
        const targetCategoria = chosenAlcance === 'instituto'
            ? 'Normativo'
            : (targetEsPrivado ? 'Coordinacion' : 'Carrera');
        const targetTipo = chosenAlcance === 'instituto'
            ? 'Normativo'
            : (targetEsPrivado ? 'Coordinacion' : 'Tarea');
        const targetColor = note.color_hex || (
            chosenAlcance === 'instituto' ? '#1E3A8A' : targetEsPrivado ? '#F59E0B' : '#3B82F6'
        );

        const payload = buildPayload({
            titulo: finalTitulo,
            descripcion: note.descripcion || '',
            tipo: targetTipo,
            fechaInicio: fechaElegida,
            fechaFin: fechaElegida,
            esTodoElDia: note.es_todo_el_dia,
            colorHex: targetColor,
            esPrivado: targetEsPrivado,
            prioridad: note.prioridad,
            estado: targetEstado,
            alertaDias: note.alerta_dias ?? '',
            recurrenciaAnual: note.recurrencia_anual ?? false,
            urlAccion: note.url_accion,
            notaDetalle: note.nota_detalle,
            idCarrera: targetIdCarrera,
        });

        setStickyNotes(prev => prev.filter(n => n.uuid !== note.uuid));
        const fechaDate = new Date(fechaElegida + 'T12:00:00');
        const newEv: Evento = {
            id_evento_calendario: '0',
            uuid: note.uuid,
            titulo: finalTitulo,
            descripcion: note.descripcion || '',
            categoria_global: targetCategoria,
            subcategoria: targetTipo,
            tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
            fecha_inicio: fechaElegida,
            fecha_fin: fechaElegida,
            es_todo_el_dia: note.es_todo_el_dia,
            color_hex: targetColor,
            es_privado: targetEsPrivado,
            id_carrera: targetIdCarrera,
            puede_gestionar: true,
            prioridad: note.prioridad,
            estado: targetEstado,
            url_accion: note.url_accion,
            creado_por: 0,
            alerta_dias: note.alerta_dias,
            recurrencia_anual: note.recurrencia_anual,
        };
        setEventos(prev => [...prev, { title: finalTitulo, start: fechaDate, end: fechaDate, allDay: true, resource: newEv }]);

        updateEvento(note.uuid, payload).then(() => {
            fetchStickyNotes();
            fetchEventos(currentDate);
            window.dispatchEvent(new CustomEvent('dosier:note-created'));
        }).catch(err => {
            console.error('Error al confirmar planificación:', err);
            showToast({
                title: 'No se pudo planificar la nota',
                body: 'Verifica tus permisos o la carrera seleccionada.',
                type: 'error',
            });
            fetchStickyNotes();
            fetchEventos(currentDate);
        });
    };

    const handleDevolverAInbox = useCallback(async (uuid: string) => {
        setDraggingUuid(null);
        setDraggingType(null);
        document.body.classList.remove('body-dragging-active');
        const sidebarZone = document.querySelector('.sticky-notes-section');
        if (sidebarZone) sidebarZone.classList.remove('drop-target-active');

        try {
            const eventFound = eventos.find(ev => ev.resource.uuid === uuid);
            if (eventFound && !eventFound.resource.es_privado) {
                return;
            }
            // Actualización optimista: quitar de eventos
            setEventos(prev => prev.filter(ev => ev.resource.uuid !== uuid));

            // Actualización optimista: reincorporar a notas rápidas inmediatamente
            if (eventFound) {
                const noteRestored: Evento = {
                    ...eventFound.resource,
                    estado: 'inbox',
                    fecha_inicio: '',
                    fecha_fin: '',
                };
                setStickyNotes(prev => [noteRestored, ...prev.filter(n => n.uuid !== uuid)]);
            }

            await devolverAInbox(uuid);
            fetchStickyNotes();
            fetchEventos(currentDate);
            window.dispatchEvent(new CustomEvent('dosier:note-created'));
        } catch (err) {
            console.error('Error al devolver evento a Inbox:', err);
            fetchStickyNotes();
            fetchEventos(currentDate);
        }
    }, [eventos, setEventos, setStickyNotes, fetchStickyNotes, fetchEventos, currentDate]);

    // Soporte para devolver al soltar arrastrando con mouse desde Kanban o Calendario (solo tareas privadas)
    React.useEffect(() => {
        if (!draggingUuid || draggingType !== 'kanban' || !draggingCanReturnToInbox) return;

        const handleWindowMouseMove = (e: MouseEvent) => {
            const targetEl = document.elementFromPoint(e.clientX, e.clientY);
            const isOver = !!targetEl?.closest('.sticky-notes-section');
            const sidebarZone = document.querySelector('.sticky-notes-section');
            if (sidebarZone) {
                if (isOver) {
                    sidebarZone.classList.add('drop-target-active');
                } else {
                    sidebarZone.classList.remove('drop-target-active');
                }
            }
        };

        const handleWindowMouseUp = (e: MouseEvent) => {
            const targetEl = document.elementFromPoint(e.clientX, e.clientY);
            const dropZone = targetEl?.closest('.sticky-notes-section');
            const sidebarZone = document.querySelector('.sticky-notes-section');
            if (sidebarZone) sidebarZone.classList.remove('drop-target-active');

            if (dropZone && draggingUuid) {
                const uuidToRestore = draggingUuid;
                handleGlobalDragEnd();
                handleDevolverAInbox(uuidToRestore);
            }
        };

        window.addEventListener('mousemove', handleWindowMouseMove);
        window.addEventListener('mouseup', handleWindowMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleWindowMouseMove);
            window.removeEventListener('mouseup', handleWindowMouseUp);
            const sidebarZone = document.querySelector('.sticky-notes-section');
            if (sidebarZone) sidebarZone.classList.remove('drop-target-active');
        };
    }, [draggingUuid, draggingType, draggingCanReturnToInbox, handleGlobalDragEnd, handleDevolverAInbox]);

    return {
        viewMode,
        setViewMode,
        draggingUuid,
        setDraggingUuid,
        draggingType,
        setDraggingType,
        draggingCanReturnToInbox,
        setDraggingCanReturnToInbox,
        dragOverColumn,
        setDragOverColumn,
        planificando,
        setPlanificando,
        handleNoteDragStart,
        handleDragStart,
        handleGlobalDragEnd,
        handleDragOver,
        handleDrop,
        handleConfirmPlanificacion,
        handleDevolverAInbox,
        handleDropNoteOnCalendar,
        dragFromOutsideItem,
    };
};
