import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { View, SlotInfo } from 'react-big-calendar';
import { format, startOfWeek, addDays, isAfter, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../api/AuthContext';
import { useConfirm } from '../../../api/ConfirmContext';
import { useNotifications } from '../../../api/NotificationsContext';
import { useRealtimeSync } from '../../../hooks/useRealtimeSync';
import {
    getEventos,
    getCarrerasUsuario,
    createEvento,
    createNormativo,
    updateEvento,
    updateNormativo,
    deleteEvento,
    deleteNormativo,
    buildPayload,
    resolveEventUrl,
    CATEGORIAS_CONFIG,
    type CalendarioCarrera,
} from '../../../services/calendarioService';
import type { CalendarEventExtended, Evento } from '../types/calendarioTypes';

export type EventoAlcance = 'coordinacion' | 'carrera' | 'instituto';

export interface SlotMenuState {
    fechaInicio: string;
    fechaFin: string;
    x: number;
    y: number;
}

export const useCalendarioEvents = (fetchStickyNotesRefetch?: () => void) => {
    const { isAdmin, isVicerrector, isCoordAcad, isCoordCarrera } = useAuth();
    const canPublishInstituto = isAdmin || isVicerrector || isCoordAcad;
    const canCreateCoordinacion = isCoordCarrera || canPublishInstituto;
    const [loading, setLoading] = useState(true);
    const [eventos, setEventos] = useState<CalendarEventExtended[]>([]);
    const [carrerasUsuario, setCarrerasUsuario] = useState<CalendarioCarrera[]>([]);
    const [selectedCarreraId, setSelectedCarreraId] = useState<number | null>(null);
    const [currentDate, setCurrentDate] = useState<Date>(new Date());
    const [view, setView] = useState<View>('month');
    const [showPeaActivity, setShowPeaActivity] = useState(false);

    const [selectedEvent, setSelectedEvent] = useState<Evento | null>(null);
    const navigate = useNavigate();
    const confirm = useConfirm();
    const { showToast } = useNotifications();

    // Form State
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [slotMenuState, setSlotMenuState] = useState<SlotMenuState | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editingUuid, setEditingUuid] = useState<string | null>(null);

    const [formTitulo, setFormTitulo] = useState('');
    const [formDescripcion, setFormDescripcion] = useState('');
    const [formTipo, setFormTipo] = useState('Reunion');
    const [formFechaInicio, setFormFechaInicio] = useState('');
    const [formFechaFin, setFormFechaFin] = useState('');
    const [formEsTodoElDia, setFormEsTodoElDia] = useState(true);
    const [formColorHex, setFormColorHex] = useState('#3B82F6');
    const [formEsPrivado, setFormEsPrivado] = useState(false);
    const [formPrioridad, setFormPrioridad] = useState('Media');
    const [formEstado, setFormEstado] = useState('Pendiente');
    const [formAlertaDias, setFormAlertaDias] = useState<number | ''>('');
    const [formRecurrenciaAnual, setFormRecurrenciaAnual] = useState(false);
    const [formEsNormativo, setFormEsNormativo] = useState(false);
    const [formRolesVisibles, setFormRolesVisibles] = useState<string>('');
    const [formUrlAccion, setFormUrlAccion] = useState<string | null>(null);
    const [formNotaDetalle, setFormNotaDetalle] = useState<string | null>(null);
    const [formOrdenBandeja, setFormOrdenBandeja] = useState<number | null>(null);
    const [formAlcance, setFormAlcance] = useState<EventoAlcance>('carrera');
    const [formIdCarrera, setFormIdCarrera] = useState<number | null>(null);
    const [isEditingInboxNote, setIsEditingInboxNote] = useState(false);

    const aplicarAlcanceDefaults = (alcance: EventoAlcance, carreraIdOverride?: number | null, preserveCustomFields = isEditing) => {
        setFormAlcance(alcance);
        if (alcance === 'instituto') {
            setFormEsPrivado(false);
            setFormEsNormativo(true);
            setFormIdCarrera(null);
            if (!preserveCustomFields) {
                setFormTipo('Normativo');
                setFormColorHex('#1E3A8A');
                setFormAlertaDias(7);
            }
        } else if (alcance === 'carrera') {
            setFormEsPrivado(false);
            setFormEsNormativo(false);
            const fallbackCarrera = carreraIdOverride ?? selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null;
            setFormIdCarrera(fallbackCarrera);
            if (!preserveCustomFields) {
                setFormTipo('Reunion');
                setFormColorHex('#3B82F6');
                setFormAlertaDias(3);
            }
        } else {
            // Gestión de Coordinación (visible para el coordinador creador y autoridades superiores)
            setFormEsPrivado(true);
            setFormEsNormativo(false);
            const fallbackCarrera = carreraIdOverride ?? selectedCarreraId ?? (isCoordCarrera ? (carrerasUsuario[0]?.id_carrera ?? null) : null);
            setFormIdCarrera(fallbackCarrera);
            if (!preserveCustomFields) {
                setFormTipo('Coordinacion');
                setFormColorHex('#F59E0B');
                setFormAlertaDias('');
            }
        }
    };

    const getDefaultAlcance = useCallback((): EventoAlcance => {
        if (carrerasUsuario.length > 0) return 'carrera';
        if (canCreateCoordinacion) return 'coordinacion';
        return 'carrera';
    }, [carrerasUsuario.length, canCreateCoordinacion]);

    const resetForm = (alcanceInicial?: EventoAlcance) => {
        const targetAlcance = alcanceInicial ?? getDefaultAlcance();
        setFormTitulo('');
        setFormDescripcion('');
        setFormFechaInicio(format(new Date(), 'yyyy-MM-dd'));
        setFormFechaFin(format(new Date(), 'yyyy-MM-dd'));
        setFormEsTodoElDia(true);
        setFormPrioridad('Media');
        setFormEstado('Pendiente');
        setFormRecurrenciaAnual(false);
        setFormRolesVisibles('');
        setFormUrlAccion(null);
        setFormNotaDetalle(null);
        setFormOrdenBandeja(null);
        setIsEditing(false);
        setIsEditingInboxNote(false);
        setEditingUuid(null);
        aplicarAlcanceDefaults(targetAlcance, undefined, false);
    };

    const handleNewEventClick = (alcanceInicial?: EventoAlcance) => {
        const targetAlcance = alcanceInicial ?? getDefaultAlcance();
        if (targetAlcance === 'carrera' && carrerasUsuario.length === 0 && !canCreateCoordinacion) {
            showToast({
                title: 'Sin carrera asignada',
                body: 'Necesitas una carrera asignada en el período activo para crear eventos.',
                type: 'warning',
            });
            return;
        }
        setSlotMenuState(null);
        resetForm(targetAlcance);
        setIsFormOpen(true);
    };

    const handleSelectSlot = useCallback((slotInfo: SlotInfo) => {
        const inicio = format(slotInfo.start, 'yyyy-MM-dd');
        const finRaw = format(slotInfo.end instanceof Date ? addDays(slotInfo.end, -1) : slotInfo.start, 'yyyy-MM-dd');
        const fin = finRaw < inicio ? inicio : finRaw;

        const availableScopes: EventoAlcance[] = [];
        if (carrerasUsuario.length > 0) availableScopes.push('carrera');
        if (canCreateCoordinacion) availableScopes.push('coordinacion');
        if (canPublishInstituto) availableScopes.push('instituto');

        if (availableScopes.length === 0) {
            showToast({
                title: 'Sin carrera asignada',
                body: 'Necesitas una carrera asignada en el período activo para crear eventos.',
                type: 'warning',
            });
            return;
        }

        if (availableScopes.length === 1) {
            resetForm(availableScopes[0]);
            setFormFechaInicio(inicio);
            setFormFechaFin(fin);
            setIsFormOpen(true);
            return;
        }

        const box = slotInfo.box as { x?: number; y?: number; clientX?: number; clientY?: number } | undefined;
        const bounds = slotInfo.bounds as { left?: number; top?: number } | undefined;
        const rawX = box?.clientX ?? box?.x ?? bounds?.left ?? (window.innerWidth / 2 - 128);
        const rawY = box?.clientY ?? box?.y ?? bounds?.top ?? (window.innerHeight / 2 - 80);
        const x = Math.min(Math.max(12, rawX), Math.max(12, window.innerWidth - 272));
        const y = Math.min(Math.max(12, rawY), Math.max(12, window.innerHeight - 220));

        setSlotMenuState({ fechaInicio: inicio, fechaFin: fin, x, y });
    }, [carrerasUsuario, selectedCarreraId, canCreateCoordinacion, canPublishInstituto, showToast]);

    const handleSelectSlotAlcance = (alcance: EventoAlcance) => {
        if (!slotMenuState) return;
        const { fechaInicio, fechaFin } = slotMenuState;
        setSlotMenuState(null);
        resetForm(alcance);
        setFormFechaInicio(fechaInicio);
        setFormFechaFin(fechaFin);
        setIsFormOpen(true);
    };

    const closeSlotMenu = useCallback(() => {
        setSlotMenuState(null);
    }, []);

    const handleEditEventClick = (ev: Evento) => {
        const isNorm = ev.categoria_global === 'Normativo' && !ev.id_carrera;
        const esInbox = !ev.fecha_inicio || ev.estado === 'Inbox';
        const alcanceActual: EventoAlcance = ev.es_privado
            ? (canCreateCoordinacion ? 'coordinacion' : 'carrera')
            : (ev.id_carrera ? 'carrera' : 'instituto');
        const tipoActual = ev.subcategoria || (ev as { tipo_evento?: string }).tipo_evento || (isNorm ? 'Normativo' : 'Reunion');
        setFormTitulo(ev.titulo);
        setFormDescripcion(ev.descripcion || '');
        setFormTipo(tipoActual);
        setFormFechaInicio(ev.fecha_inicio || '');
        setFormFechaFin(ev.fecha_fin || ev.fecha_inicio || '');
        setFormEsTodoElDia(ev.es_todo_el_dia);
        setFormColorHex(ev.color_hex || (isNorm ? '#1E3A8A' : '#3B82F6'));
        setFormEsPrivado(ev.es_privado);
        setFormPrioridad(ev.prioridad || 'Media');
        setFormEstado(esInbox ? 'Inbox' : (ev.estado || 'Pendiente'));
        setFormAlertaDias(ev.alerta_dias ?? '');
        setFormRecurrenciaAnual(ev.recurrencia_anual ?? false);
        setFormEsNormativo(alcanceActual === 'instituto');
        setFormAlcance(alcanceActual);
        setFormIdCarrera(ev.id_carrera ?? (alcanceActual === 'carrera' ? (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null) : null));
        setFormRolesVisibles(ev.roles_visibles || '');
        setFormUrlAccion(ev.url_accion ?? null);
        setFormNotaDetalle(ev.nota_detalle ?? null);
        setFormOrdenBandeja(ev.orden_bandeja ?? null);
        setEditingUuid(ev.uuid);
        setIsEditing(true);
        setIsEditingInboxNote(esInbox);
        setIsFormOpen(true);
        setSelectedEvent(null);
    };

    const getFormPayload = () => {
        const isInbox = isEditingInboxNote && !formFechaInicio;
        const effectivePrivado = isInbox ? true : (formAlcance === 'coordinacion' && canCreateCoordinacion);
        const effectiveIdCarrera = isInbox
            ? null
            : formAlcance === 'instituto'
                ? null
                : (formIdCarrera ?? (formAlcance === 'carrera' ? (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null) : null));
        return buildPayload({
            titulo: formTitulo,
            descripcion: formDescripcion,
            tipo: formTipo,
            fechaInicio: isInbox ? null : formFechaInicio,
            fechaFin: isInbox ? null : formFechaFin,
            esTodoElDia: formEsTodoElDia,
            colorHex: formColorHex,
            esPrivado: effectivePrivado,
            prioridad: formPrioridad,
            estado: isInbox ? 'Inbox' : (formEstado === 'Inbox' ? 'Pendiente' : formEstado),
            alertaDias: formAlertaDias,
            recurrenciaAnual: formRecurrenciaAnual,
            urlAccion: formUrlAccion,
            notaDetalle: formNotaDetalle,
            ordenBandeja: isInbox ? formOrdenBandeja : null,
            rolesVisibles: formRolesVisibles || null,
            idCarrera: effectiveIdCarrera,
        });
    };

    const handleSaveEvent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formTitulo.trim()) return;
        if (!isEditingInboxNote && !formFechaInicio) {
            showToast({
                title: 'Fecha requerida',
                body: 'Los eventos del calendario requieren una fecha de inicio.',
                type: 'warning',
            });
            return;
        }
        if (formFechaInicio && formFechaFin && formFechaFin < formFechaInicio) {
            showToast({
                title: 'Rango de fechas inválido',
                body: 'La fecha de fin no puede ser anterior a la fecha de inicio.',
                type: 'warning',
            });
            return;
        }
        if (formAlcance === 'carrera' && formFechaInicio && !formIdCarrera) {
            showToast({
                title: 'Selecciona una carrera',
                body: 'Debes indicar a qué carrera pertenece este evento.',
                type: 'warning',
            });
            return;
        }
        try {
            setLoading(true);
            if (canPublishInstituto && formAlcance === 'instituto') {
                if (isEditing && editingUuid) {
                    await updateNormativo(editingUuid, getFormPayload());
                } else {
                    await createNormativo(getFormPayload());
                }
            } else {
                if (isEditing && editingUuid) {
                    await updateEvento(editingUuid, getFormPayload());
                } else {
                    await createEvento(getFormPayload());
                }
            }
            setIsFormOpen(false);
            fetchEventos(currentDate, selectedCarreraId);
            if (fetchStickyNotesRefetch && (isEditing || isEditingInboxNote)) {
                fetchStickyNotesRefetch();
            }
        } catch (error) {
            console.error('Error al guardar evento:', error);
            showToast({
                title: 'No se pudo guardar el evento',
                body: 'Verifica tus permisos o la conexión con el servidor.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteEvent = async (uuid: string) => {
        const isNorm = selectedEvent?.categoria_global === 'Normativo' && !selectedEvent?.id_carrera;
        const ok = await confirm({
            title: isNorm ? 'Eliminar Hito Institucional' : 'Eliminar Evento',
            message: isNorm
                ? '¿Está seguro de que desea eliminar este hito normativo institucional?'
                : '¿Está seguro de que desea eliminar este evento/tarea?',
            confirmText: 'Eliminar',
            cancelText: 'Cancelar',
            variant: 'destructive'
        });
        if (!ok) return;

        try {
            setLoading(true);
            if (canPublishInstituto && isNorm) {
                await deleteNormativo(uuid);
            } else {
                await deleteEvento(uuid);
            }
            setSelectedEvent(null);
            fetchEventos(currentDate, selectedCarreraId);
            if (fetchStickyNotesRefetch) fetchStickyNotesRefetch();
        } catch (error) {
            console.error('Error al eliminar evento:', error);
            showToast({
                title: 'No se pudo eliminar el evento',
                body: 'Verifica tus permisos o intenta nuevamente.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    };

    const canDragOrModifyEvent = (ev?: Evento | null): boolean => {
        if (!ev) return false;
        if (ev.tipo_entidad_origen && ev.tipo_entidad_origen !== 'CALENDARIO_NORMATIVO') return false;
        return Boolean(ev.puede_gestionar);
    };

    const handleQuickComplete = async (ev: Evento) => {
        const previousEstado = ev.estado || 'Pendiente';
        const basePayloadFields = {
            titulo: ev.titulo,
            descripcion: ev.descripcion,
            tipo: ev.subcategoria,
            fechaInicio: ev.fecha_inicio,
            fechaFin: ev.fecha_fin || '',
            esTodoElDia: ev.es_todo_el_dia,
            colorHex: ev.color_hex || '#F59E0B',
            esPrivado: ev.es_privado,
            prioridad: ev.prioridad,
            alertaDias: ev.alerta_dias ?? '',
            recurrenciaAnual: ev.recurrencia_anual ?? false,
            urlAccion: ev.url_accion,
            rolesVisibles: ev.roles_visibles ?? null,
            idCarrera: ev.id_carrera ?? null,
        };
        const payload = buildPayload({
            ...basePayloadFields,
            estado: 'Completado',
        });
        try {
            setLoading(true);
            await updateEvento(ev.uuid, payload);
            setSelectedEvent(null);
            fetchEventos(currentDate, selectedCarreraId);
            showToast({
                title: 'Evento completado',
                body: `"${ev.titulo}" fue marcado como completado.`,
                type: 'success',
                onUndo: async () => {
                    const revertPayload = buildPayload({
                        ...basePayloadFields,
                        estado: previousEstado,
                    });
                    await updateEvento(ev.uuid, revertPayload);
                    fetchEventos(currentDate, selectedCarreraId);
                },
            });
        } catch (error) {
            console.error('Error al completar evento de usuario:', error);
            showToast({
                title: 'Error al completar evento',
                body: 'No se pudo actualizar el estado del evento.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    };

    const fetchEventos = useCallback(async (date: Date, carreraId: number | null = selectedCarreraId) => {
        try {
            setLoading(true);
            const raw = await getEventos(date, carreraId);
            const parsed: CalendarEventExtended[] = raw
                .filter(ev => Boolean(ev.fecha_inicio || (ev as any).fechaInicio))
                .map((ev) => {
                    const fInicio = (ev.fecha_inicio || (ev as any).fechaInicio) as string;
                    const fFin = (ev.fecha_fin || (ev as any).fechaFin) as string | null;
                    const [yI, mI, dI] = fInicio.split('-').map(Number);
                    const start = new Date(yI, mI - 1, dI);
                    let end = start;
                    if (fFin) {
                        const [yF, mF, dF] = fFin.split('-').map(Number);
                        end = new Date(yF, mF - 1, dF);
                    }
                    const normalizedResource: Evento = {
                        ...ev,
                        categoria_global: ev.categoria_global || (ev as any).categoriaGlobal || 'Personal',
                        subcategoria: ev.subcategoria || (ev as any).subcategoria || 'General',
                        fecha_inicio: fInicio,
                        fecha_fin: fFin,
                        es_todo_el_dia: ev.es_todo_el_dia ?? (ev as any).esTodoElDia ?? true,
                        color_hex: ev.color_hex || (ev as any).colorHex || null,
                        url_accion: ev.url_accion || (ev as any).urlAccion || null,
                        es_privado: ev.es_privado ?? (ev as any).esPrivado ?? false,
                        creado_por: ev.creado_por ?? (ev as any).creadoPor ?? null,
                        roles_visibles: ev.roles_visibles ?? (ev as any).rolesVisibles ?? null,
                        id_carrera: ev.id_carrera ?? (ev as any).idCarrera ?? null,
                        nombre_carrera: ev.nombre_carrera ?? (ev as any).nombreCarrera ?? null,
                        nombre_docente: ev.nombre_docente ?? (ev as any).nombreDocente ?? null,
                        puede_gestionar: ev.puede_gestionar ?? (ev as any).puedeGestionar ?? false,
                    };
                    return {
                        title: ev.titulo,
                        start,
                        end,
                        allDay: normalizedResource.es_todo_el_dia,
                        resource: normalizedResource
                    };
                });
            setEventos(parsed);
        } catch (error) {
            console.error('Error al cargar eventos del calendario:', error);
        } finally {
            setLoading(false);
        }
    }, [selectedCarreraId]);

    const handleEventDrop = useCallback(async ({ event, start, end }: any) => {
        const ev: Evento = event.resource;
        if (!canDragOrModifyEvent(ev)) return;

        const nuevaInicio = format(start as Date, 'yyyy-MM-dd');
        const nuevaFin = format(end as Date, 'yyyy-MM-dd');

        const payload = buildPayload({
            titulo: ev.titulo,
            descripcion: ev.descripcion,
            tipo: ev.subcategoria,
            fechaInicio: nuevaInicio,
            fechaFin: nuevaFin < nuevaInicio ? nuevaInicio : nuevaFin,
            esTodoElDia: ev.es_todo_el_dia,
            colorHex: ev.color_hex || '#F59E0B',
            esPrivado: ev.es_privado,
            prioridad: ev.prioridad,
            estado: ev.estado,
            alertaDias: ev.alerta_dias ?? '',
            recurrenciaAnual: ev.recurrencia_anual ?? false,
            urlAccion: ev.url_accion,
            rolesVisibles: ev.roles_visibles ?? null,
            idCarrera: ev.id_carrera ?? null,
        });

        try {
            await updateEvento(ev.uuid, payload);
            fetchEventos(currentDate, selectedCarreraId);
        } catch (error) {
            console.error('Error al mover evento:', error);
        }
    }, [currentDate, selectedCarreraId, fetchEventos]);

    const handleEventResize = useCallback(async ({ event, start, end }: any) => {
        const ev: Evento = event.resource;
        if (!canDragOrModifyEvent(ev)) return;

        const nuevaInicio = format(start as Date, 'yyyy-MM-dd');
        const nuevaFin = format(end as Date, 'yyyy-MM-dd');

        const payload = buildPayload({
            titulo: ev.titulo,
            descripcion: ev.descripcion,
            tipo: ev.subcategoria,
            fechaInicio: nuevaInicio,
            fechaFin: nuevaFin < nuevaInicio ? nuevaInicio : nuevaFin,
            esTodoElDia: ev.es_todo_el_dia,
            colorHex: ev.color_hex || '#F59E0B',
            esPrivado: ev.es_privado,
            prioridad: ev.prioridad,
            estado: ev.estado,
            alertaDias: ev.alerta_dias ?? '',
            recurrenciaAnual: ev.recurrencia_anual ?? false,
            urlAccion: ev.url_accion,
            rolesVisibles: ev.roles_visibles ?? null,
            idCarrera: ev.id_carrera ?? null,
        });
        try {
            await updateEvento(ev.uuid, payload);
            fetchEventos(currentDate, selectedCarreraId);
        } catch (error) {
            console.error('Error al redimensionar evento:', error);
        }
    }, [currentDate, selectedCarreraId, fetchEventos]);

    useEffect(() => {
        getCarrerasUsuario()
            .then(data => setCarrerasUsuario(data || []))
            .catch(() => setCarrerasUsuario([]));
    }, []);

    useEffect(() => {
        fetchEventos(currentDate, selectedCarreraId);
    }, [currentDate, selectedCarreraId, fetchEventos]);

    useRealtimeSync({
        onSync: () => fetchEventos(currentDate, selectedCarreraId),
        events: ['dosier-projects-changed'],
        intervalMs: 0,
    });

    const handleNavigate = (newDate: Date) => setCurrentDate(newDate);
    const handleSelectEvent = (event: CalendarEventExtended) => setSelectedEvent(event.resource);

    const handleGoToEventAction = (ev: Evento) => {
        setSelectedEvent(null);
        const targetUrl = resolveEventUrl(ev, isAdmin);
        if (targetUrl) {
            if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
                window.open(targetUrl, '_blank');
            } else {
                navigate(targetUrl);
            }
        }
    };

    const eventCountsByDate = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const ev of eventos) {
            const dateStr = ev.resource?.fecha_inicio;
            if (dateStr) {
                counts[dateStr] = (counts[dateStr] || 0) + 1;
            }
        }
        return counts;
    }, [eventos]);

    const eventStyleGetter = (event: CalendarEventExtended) => {
        const ev = event.resource;
        const isCompleted = ev.estado === 'Completado';
        const color = ev.color_hex || CATEGORIAS_CONFIG[ev.categoria_global]?.color || '#6B7280';
        const dateStr = ev.fecha_inicio;
        const countOnDay = (dateStr && eventCountsByDate[dateStr]) || 1;
        const isSpacious = countOnDay <= 2;

        return {
            className: isSpacious ? 'rbc-event-spacious' : 'rbc-event-compact',
            style: {
                backgroundColor: isCompleted ? 'transparent' : color,
                borderRadius: isSpacious ? '8px' : '6px',
                opacity: 1,
                color: isCompleted ? color : '#ffffff',
                border: isCompleted ? `1.5px solid ${color}` : '0px',
                display: 'block',
                fontSize: isSpacious ? '12.5px' : '11.5px',
                padding: isSpacious ? '6px 10px' : '2.5px 7px',
                minHeight: isSpacious ? '32px' : '22px',
                fontWeight: isSpacious ? '600' : '500',
                transition: 'all 0.15s ease',
                textDecoration: isCompleted ? 'line-through' : 'none',
                boxShadow: isSpacious ? '0 2px 4px rgba(0, 0, 0, 0.1)' : '0 1px 2px rgba(0, 0, 0, 0.05)',
            }
        };
    };

    const filteredEventos = eventos;

    const peaActivityCount = useMemo(
        () => eventos.filter(ev => ev.resource?.tipo_entidad_origen === 'PEA').length,
        [eventos]
    );

    const calendarVisibleEventos = useMemo(
        () => (showPeaActivity ? eventos : eventos.filter(ev => ev.resource?.tipo_entidad_origen !== 'PEA')),
        [eventos, showPeaActivity]
    );

    const hoy = startOfDay(new Date());
    const proximosEventos = [...calendarVisibleEventos]
        .filter(ev => isAfter(ev.start as Date, hoy) || format(ev.start as Date, 'yyyy-MM-dd') === format(hoy, 'yyyy-MM-dd'))
        .sort((a, b) => (a.start as Date).getTime() - (b.start as Date).getTime())
        .slice(0, 7);

    const isDraggable = (event: object) => {
        return canDragOrModifyEvent((event as CalendarEventExtended).resource);
    };

    const handleNavigateClick = (action: 'PREV' | 'NEXT' | 'TODAY') => {
        let newDate = new Date(currentDate);
        if (action === 'TODAY') {
            newDate = new Date();
        } else {
            const multiplier = action === 'PREV' ? -1 : 1;
            if (view === 'month') {
                newDate.setMonth(newDate.getMonth() + multiplier);
            } else if (view === 'week') {
                newDate.setDate(newDate.getDate() + (7 * multiplier));
            } else if (view === 'day') {
                newDate.setDate(newDate.getDate() + multiplier);
            } else if (view === 'agenda') {
                newDate.setMonth(newDate.getMonth() + multiplier);
            }
        }
        setCurrentDate(newDate);
    };

    const getLabelFecha = () => {
        if (view === 'month') {
            return format(currentDate, 'MMMM yyyy', { locale: es }).replace(/^\w/, c => c.toUpperCase());
        }
        if (view === 'day') {
            return format(currentDate, "d 'de' MMMM", { locale: es });
        }
        if (view === 'week') {
            const start = startOfWeek(currentDate, { weekStartsOn: 1 });
            const end = addDays(start, 6);
            return `${format(start, 'd MMM')} - ${format(end, 'd MMM')}`;
        }
        return format(currentDate, 'MMMM yyyy', { locale: es }).replace(/^\w/, c => c.toUpperCase());
    };

    return {
        loading,
        setLoading,
        eventos,
        setEventos,
        currentDate,
        setCurrentDate,
        view,
        setView,
        filteredEventos,
        calendarVisibleEventos,
        showPeaActivity,
        setShowPeaActivity,
        peaActivityCount,
        proximosEventos,
        selectedEvent,
        setSelectedEvent,
        isFormOpen,
        setIsFormOpen,
        isEditing,
        editingUuid,
        formTitulo,
        setFormTitulo,
        formDescripcion,
        setFormDescripcion,
        formTipo,
        setFormTipo,
        formFechaInicio,
        setFormFechaInicio,
        formFechaFin,
        setFormFechaFin,
        formEsTodoElDia,
        setFormEsTodoElDia,
        formColorHex,
        setFormColorHex,
        formEsPrivado,
        setFormEsPrivado,
        formPrioridad,
        setFormPrioridad,
        formEstado,
        setFormEstado,
        formAlertaDias,
        setFormAlertaDias,
        formRecurrenciaAnual,
        setFormRecurrenciaAnual,
        formEsNormativo,
        setFormEsNormativo,
        formRolesVisibles,
        setFormRolesVisibles,
        formAlcance,
        setFormAlcance,
        aplicarAlcanceDefaults,
        formIdCarrera,
        setFormIdCarrera,
        carrerasUsuario,
        selectedCarreraId,
        setSelectedCarreraId,
        canPublishInstituto,
        canCreateCoordinacion,
        isEditingInboxNote,
        slotMenuState,
        closeSlotMenu,
        handleSelectSlotAlcance,
        resetForm,
        handleNewEventClick,
        handleSelectSlot,
        handleEditEventClick,
        handleSaveEvent,
        handleDeleteEvent,
        handleQuickComplete,
        handleEventDrop,
        handleEventResize,
        fetchEventos,
        handleNavigate,
        handleSelectEvent,
        handleGoToEventAction,
        eventStyleGetter,
        isDraggable,
        handleNavigateClick,
        getLabelFecha,
    };
};
