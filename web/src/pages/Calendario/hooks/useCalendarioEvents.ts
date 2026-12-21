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
    getCatalogoPlanificacion,
    createEvento,
    createNormativo,
    updateEvento,
    updateNormativo,
    deleteEvento,
    deleteNormativo,
    desglosarEvento,
    buildPayload,
    resolveEventUrl,
    CATEGORIAS_CONFIG,
    type CalendarioCarrera,
    type CalendarioPlantilla,
    type CalendarioDocente,
    type CalendarioDestinatarioInput,
} from '../../../services/calendarioService';
import type { CalendarEventExtended, Evento } from '../types/calendarioTypes';

export type EventoAlcance = 'coordinacion' | 'carrera' | 'docente' | 'instituto';

export interface SlotMenuState {
    fechaInicio: string;
    fechaFin: string;
    x: number;
    y: number;
}

export interface ParentEventContext {
    id: number | null;
    uuid: string;
    titulo: string;
    fechaTecho: string | null;
    codigoPlantilla: string | null;
    nombrePlantilla: string | null;
}

const extractApiErrorMessage = (error: unknown, fallback: string): string => {
    const err = error as { response?: { data?: { message?: string; detail?: string } } };
    return err?.response?.data?.message || err?.response?.data?.detail || fallback;
};

export const useCalendarioEvents = () => {
    const { isAdmin, isVicerrector, isCoordAcad, isCoordCarrera } = useAuth();
    const canPublishInstituto = isAdmin || isVicerrector || isCoordAcad;
    const canCreateCoordinacion = isCoordCarrera || canPublishInstituto;
    const canAssignDocentes = isCoordCarrera || canPublishInstituto;

    const [loading, setLoading] = useState(true);
    const [eventos, setEventos] = useState<CalendarEventExtended[]>([]);
    const [carrerasUsuario, setCarrerasUsuario] = useState<CalendarioCarrera[]>([]);
    const [plantillasCatalogo, setPlantillasCatalogo] = useState<CalendarioPlantilla[]>([]);
    const [docentesCatalogo, setDocentesCatalogo] = useState<CalendarioDocente[]>([]);
    const [periodoActivo, setPeriodoActivo] = useState<{ id: string | null; nombre: string | null }>({ id: null, nombre: null });

    const [selectedCarreraId, setSelectedCarreraId] = useState<number | null>(null);
    const [selectedPlantillaCode, setSelectedPlantillaCode] = useState<string>('');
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
    const [formTipo, setFormTipo] = useState('Hito');
    const [formFechaInicio, setFormFechaInicio] = useState('');
    const [formFechaFin, setFormFechaFin] = useState('');
    const [formEsTodoElDia, setFormEsTodoElDia] = useState(true);
    const [formColorHex, setFormColorHex] = useState('#0070f3');
    const [formEsPrivado, setFormEsPrivado] = useState(false);
    const [formPrioridad, setFormPrioridad] = useState('Media');
    const [formEstado, setFormEstado] = useState('Pendiente');
    const [formAlertaDias, setFormAlertaDias] = useState<number | ''>('');
    const [formRecurrenciaAnual, setFormRecurrenciaAnual] = useState(false);
    const [formEsNormativo, setFormEsNormativo] = useState(false);
    const [formRolesVisibles, setFormRolesVisibles] = useState<string>('');
    const [formUrlAccion, setFormUrlAccion] = useState<string | null>(null);
    const [formAlcance, setFormAlcance] = useState<EventoAlcance>('carrera');
    const [formIdCarrera, setFormIdCarrera] = useState<number | null>(null);
    const [formCodigoPlantilla, setFormCodigoPlantilla] = useState<string>('');
    const [formDestinatarioCarreras, setFormDestinatarioCarreras] = useState<number[]>([]);
    const [formDestinatarioDocentes, setFormDestinatarioDocentes] = useState<string[]>([]);
    const [formParentContext, setFormParentContext] = useState<ParentEventContext | null>(null);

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
                setFormTipo('Hito');
                setFormColorHex('#0070f3');
                setFormAlertaDias(3);
            }
        } else if (alcance === 'docente') {
            setFormEsPrivado(false);
            setFormEsNormativo(false);
            const fallbackCarrera = carreraIdOverride ?? selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null;
            setFormIdCarrera(fallbackCarrera);
            if (!preserveCustomFields) {
                setFormTipo('Hito');
                setFormColorHex('#8B5CF6');
                setFormAlertaDias(3);
            }
        } else {
            // Coordinación: si es Autoridad Superior, es asignación dirigida a Coordinadores de Carrera (esPrivado = false);
            // si es Coordinador de Carrera, es gestión interna de coordinación (esPrivado = true).
            setFormEsPrivado(!canPublishInstituto);
            setFormEsNormativo(false);
            const fallbackCarrera = canPublishInstituto
                ? null
                : (carreraIdOverride ?? selectedCarreraId ?? (isCoordCarrera ? (carrerasUsuario[0]?.id_carrera ?? null) : null));
            setFormIdCarrera(fallbackCarrera);
            if (!preserveCustomFields) {
                setFormTipo('Coordinacion');
                setFormColorHex('#F59E0B');
                setFormAlertaDias(canPublishInstituto ? 5 : '');
            }
        }
    };

    const getDefaultAlcance = useCallback((): EventoAlcance => {
        if (canPublishInstituto) return 'coordinacion';
        if (carrerasUsuario.length > 0) return 'carrera';
        if (canCreateCoordinacion) return 'coordinacion';
        return 'carrera';
    }, [canPublishInstituto, carrerasUsuario.length, canCreateCoordinacion]);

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
        setFormCodigoPlantilla('');
        setFormDestinatarioCarreras([]);
        setFormDestinatarioDocentes([]);
        setFormParentContext(null);
        setIsEditing(false);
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

    const handleOpenDesglose = (padre: Evento) => {
        const fechaTecho = padre.fecha_fin || padre.fecha_inicio;
        const hoyStr = format(new Date(), 'yyyy-MM-dd');
        const inicioSugerido = padre.fecha_inicio > hoyStr ? padre.fecha_inicio : hoyStr;
        const inicioFinal = fechaTecho && inicioSugerido > fechaTecho ? fechaTecho : inicioSugerido;

        setSelectedEvent(null);
        setSlotMenuState(null);
        setIsEditing(false);
        setEditingUuid(null);
        setFormParentContext({
            id: padre.id_entidad_origen ?? null,
            uuid: padre.uuid,
            titulo: padre.titulo,
            fechaTecho: fechaTecho || null,
            codigoPlantilla: padre.codigo_plantilla ?? null,
            nombrePlantilla: padre.nombre_plantilla ?? null,
        });
        setFormTitulo(padre.titulo);
        setFormDescripcion(padre.descripcion || '');
        setFormTipo(padre.subcategoria || 'Hito');
        setFormFechaInicio(inicioFinal);
        setFormFechaFin(fechaTecho || inicioFinal);
        setFormEsTodoElDia(true);
        setFormPrioridad(padre.prioridad || 'Media');
        setFormEstado('Pendiente');
        setFormAlertaDias(padre.alerta_dias ?? 3);
        setFormRecurrenciaAnual(false);
        setFormRolesVisibles('');
        setFormUrlAccion(padre.url_accion ?? null);
        setFormCodigoPlantilla(padre.codigo_plantilla || '');
        setFormDestinatarioCarreras([]);
        setFormDestinatarioDocentes([]);
        aplicarAlcanceDefaults('carrera', padre.id_carrera ?? selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null, true);
        setFormColorHex('#0070f3');
        setIsFormOpen(true);
    };

    const handleSelectSlot = useCallback((slotInfo: SlotInfo) => {
        const inicio = format(slotInfo.start, 'yyyy-MM-dd');
        const finRaw = format(slotInfo.end instanceof Date ? addDays(slotInfo.end, -1) : slotInfo.start, 'yyyy-MM-dd');
        const fin = finRaw < inicio ? inicio : finRaw;

        const availableScopes: EventoAlcance[] = [];
        if (canPublishInstituto) availableScopes.push('instituto');
        if (canCreateCoordinacion) availableScopes.push('coordinacion');
        if (carrerasUsuario.length > 0) availableScopes.push('carrera');
        if (canAssignDocentes) availableScopes.push('docente');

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
        const x = Math.min(Math.max(12, rawX), Math.max(12, window.innerWidth - 310));
        const y = Math.min(Math.max(12, rawY), Math.max(12, window.innerHeight - 280));

        setSlotMenuState({ fechaInicio: inicio, fechaFin: fin, x, y });
    }, [carrerasUsuario, selectedCarreraId, canCreateCoordinacion, canPublishInstituto, canAssignDocentes, showToast]);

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
        const alcanceRaw = (ev.alcance || '').toUpperCase();
        const alcanceActual: EventoAlcance =
            alcanceRaw === 'DOCENTE'
                ? 'docente'
                : alcanceRaw === 'COORDINACION' || ev.es_privado
                    ? (canCreateCoordinacion ? 'coordinacion' : 'carrera')
                    : alcanceRaw === 'CARRERA' || ev.id_carrera
                        ? 'carrera'
                        : 'instituto';
        const tipoActual = ev.subcategoria || 'Hito';

        setFormTitulo(ev.titulo);
        setFormDescripcion(ev.descripcion || '');
        setFormTipo(tipoActual);
        setFormFechaInicio(ev.fecha_inicio || '');
        setFormFechaFin(ev.fecha_fin || ev.fecha_inicio || '');
        setFormEsTodoElDia(ev.es_todo_el_dia);
        setFormColorHex(ev.color_hex || '#0070f3');
        setFormEsPrivado(ev.es_privado);
        setFormPrioridad(ev.prioridad || 'Media');
        setFormEstado(ev.estado || 'Pendiente');
        setFormAlertaDias(ev.alerta_dias ?? '');
        setFormRecurrenciaAnual(ev.recurrencia_anual ?? false);
        setFormEsNormativo(alcanceActual === 'instituto');
        setFormAlcance(alcanceActual);
        setFormIdCarrera(ev.id_carrera ?? (alcanceActual === 'carrera' || alcanceActual === 'docente' ? (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null) : null));
        setFormRolesVisibles(ev.roles_visibles || '');
        setFormUrlAccion(ev.url_accion ?? null);
        setFormCodigoPlantilla(ev.codigo_plantilla || '');
        setFormDestinatarioCarreras(
            (ev.destinatarios || []).filter(d => d.id_carrera != null && !d.id_docente_sigafi).map(d => d.id_carrera as number)
        );
        setFormDestinatarioDocentes(
            (ev.destinatarios || []).filter(d => Boolean(d.id_docente_sigafi)).map(d => d.id_docente_sigafi as string)
        );
        setFormParentContext(
            ev.uuid_evento_padre
                ? {
                    id: ev.id_evento_padre ?? null,
                    uuid: ev.uuid_evento_padre,
                    titulo: ev.titulo_evento_padre || 'Plazo superior',
                    fechaTecho: ev.fecha_techo_padre ?? null,
                    codigoPlantilla: ev.codigo_plantilla ?? null,
                    nombrePlantilla: ev.nombre_plantilla ?? null,
                }
                : null
        );
        setEditingUuid(ev.uuid);
        setIsEditing(true);
        setIsFormOpen(true);
        setSelectedEvent(null);
    };

    const getFormPayload = () => {
        const alcanceApi = formAlcance.toUpperCase();
        const effectivePrivado = formAlcance === 'coordinacion' && !canPublishInstituto;
        const effectiveIdCarrera = formAlcance === 'instituto'
            ? null
            : formAlcance === 'coordinacion' && canPublishInstituto
                ? null
                : (formIdCarrera ?? (formAlcance === 'carrera' || formAlcance === 'docente' ? (selectedCarreraId ?? carrerasUsuario[0]?.id_carrera ?? null) : null));

        let destinatarios: CalendarioDestinatarioInput[] | null = null;
        if (formAlcance === 'docente') {
            destinatarios = formDestinatarioDocentes.map(sigafi => ({
                id_carrera: effectiveIdCarrera,
                id_docente_sigafi: sigafi,
                fecha_limite_propia: formFechaFin || formFechaInicio || null,
            }));
        } else if (formAlcance === 'coordinacion' && canPublishInstituto) {
            destinatarios = formDestinatarioCarreras.map(idCarr => ({
                id_carrera: idCarr,
                id_docente_sigafi: null,
                fecha_limite_propia: formFechaFin || formFechaInicio || null,
            }));
        }

        return buildPayload({
            titulo: formTitulo,
            descripcion: formDescripcion,
            tipo: formTipo,
            fechaInicio: formFechaInicio,
            fechaFin: formFechaFin,
            esTodoElDia: formEsTodoElDia,
            colorHex: formColorHex,
            esPrivado: effectivePrivado,
            prioridad: formPrioridad,
            estado: formEstado || 'Pendiente',
            alertaDias: formAlertaDias,
            recurrenciaAnual: formRecurrenciaAnual,
            urlAccion: formUrlAccion,
            rolesVisibles: formRolesVisibles || null,
            idCarrera: effectiveIdCarrera,
            idEventoPadre: formParentContext?.id ?? null,
            idPeriodo: periodoActivo.id,
            codigoPlantilla: formCodigoPlantilla || null,
            alcance: alcanceApi,
            destinatarios,
        });
    };

    const handleSaveEvent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formTitulo.trim()) return;
        if (!formFechaInicio) {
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
        const fechaLimite = formFechaFin || formFechaInicio;
        if (formParentContext?.fechaTecho && fechaLimite > formParentContext.fechaTecho) {
            showToast({
                title: 'Supera la fecha techo',
                body: `La fecha límite (${fechaLimite}) no puede superar el techo fijado (${formParentContext.fechaTecho}).`,
                type: 'warning',
            });
            return;
        }
        const effectiveCarreraForSave = formIdCarrera ?? (carrerasUsuario.length === 1 ? carrerasUsuario[0].id_carrera : null);
        if ((formAlcance === 'carrera' || formAlcance === 'docente') && !effectiveCarreraForSave) {
            showToast({
                title: 'Selecciona una carrera',
                body: 'Debes indicar a qué carrera pertenece esta asignación.',
                type: 'warning',
            });
            return;
        }
        if (formAlcance === 'docente' && formDestinatarioDocentes.length === 0) {
            showToast({
                title: 'Selecciona al menos un docente',
                body: 'Para asignar a docentes específicos debes marcar al menos un destinatario.',
                type: 'warning',
            });
            return;
        }

        try {
            setLoading(true);
            if (!isEditing && formParentContext) {
                await desglosarEvento(formParentContext.uuid, {
                    titulo: formTitulo.trim(),
                    descripcion: formDescripcion.trim() || null,
                    fecha_inicio: formFechaInicio,
                    fecha_fin: formFechaFin || null,
                    id_carrera: effectiveCarreraForSave,
                    docentes_sigafi: formAlcance === 'docente' ? formDestinatarioDocentes : null,
                    alerta_dias: formAlertaDias !== '' ? Number(formAlertaDias) : null,
                    color_hex: formColorHex,
                    prioridad: formPrioridad,
                });
                showToast({
                    title: 'Fecha asignada',
                    body: formAlcance === 'docente'
                        ? `Se notificó a ${formDestinatarioDocentes.length} docente(s) dentro del plazo techo.`
                        : 'Se publicó la fecha límite para toda la carrera y se notificó a los docentes.',
                    type: 'success',
                });
            } else if (canPublishInstituto && formAlcance === 'instituto') {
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
            setFormParentContext(null);
            fetchEventos(currentDate, selectedCarreraId);
        } catch (error) {
            console.error('Error al guardar evento:', error);
            showToast({
                title: 'No se pudo guardar el evento',
                body: extractApiErrorMessage(error, 'Verifica tus permisos o la conexión con el servidor.'),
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
                : '¿Está seguro de que desea eliminar este evento o plazo?',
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
        } catch (error) {
            console.error('Error al eliminar evento:', error);
            showToast({
                title: 'No se pudo eliminar el evento',
                body: extractApiErrorMessage(error, 'Verifica tus permisos o intenta nuevamente.'),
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
            colorHex: ev.color_hex || '#0070f3',
            esPrivado: ev.es_privado,
            prioridad: ev.prioridad,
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
            console.error('Error al completar evento:', error);
            showToast({
                title: 'Error al completar evento',
                body: extractApiErrorMessage(error, 'No se pudo actualizar el estado del evento.'),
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
                .filter(ev => Boolean(ev.fecha_inicio))
                .map((ev) => {
                    const fInicio = ev.fecha_inicio;
                    const fFin = ev.fecha_fin || null;
                    const [yI, mI, dI] = fInicio.split('-').map(Number);
                    const start = new Date(yI, mI - 1, dI);
                    let end = start;
                    if (fFin) {
                        const [yF, mF, dF] = fFin.split('-').map(Number);
                        end = new Date(yF, mF - 1, dF);
                    }
                    const normalizedResource: Evento = {
                        ...ev,
                        categoria_global: ev.categoria_global || 'Personal',
                        subcategoria: ev.subcategoria || 'General',
                        fecha_inicio: fInicio,
                        fecha_fin: fFin,
                        es_todo_el_dia: ev.es_todo_el_dia ?? true,
                        color_hex: ev.color_hex || null,
                        url_accion: ev.url_accion || null,
                        es_privado: ev.es_privado ?? false,
                        creado_por: ev.creado_por ?? null,
                        roles_visibles: ev.roles_visibles ?? null,
                        id_carrera: ev.id_carrera ?? null,
                        nombre_carrera: ev.nombre_carrera ?? null,
                        nombre_docente: ev.nombre_docente ?? null,
                        puede_gestionar: ev.puede_gestionar ?? false,
                        id_evento_padre: ev.id_evento_padre ?? null,
                        uuid_evento_padre: ev.uuid_evento_padre ?? null,
                        titulo_evento_padre: ev.titulo_evento_padre ?? null,
                        fecha_techo_padre: ev.fecha_techo_padre ?? null,
                        id_periodo: ev.id_periodo ?? null,
                        codigo_plantilla: ev.codigo_plantilla ?? null,
                        nombre_plantilla: ev.nombre_plantilla ?? null,
                        alcance: ev.alcance || (ev.es_privado ? 'COORDINACION' : ev.id_carrera ? 'CARRERA' : 'INSTITUTO'),
                        destinatarios: ev.destinatarios ?? null,
                        cantidad_desgloses: ev.cantidad_desgloses ?? 0,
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

    const handleEventMoveOrResize = useCallback(async ({ event, start, end }: { event: CalendarEventExtended; start: Date | string; end: Date | string }) => {
        const ev: Evento = event.resource;
        if (!canDragOrModifyEvent(ev)) return;

        const nuevaInicio = format(new Date(start), 'yyyy-MM-dd');
        const nuevaFinRaw = format(new Date(end), 'yyyy-MM-dd');
        const nuevaFin = nuevaFinRaw < nuevaInicio ? nuevaInicio : nuevaFinRaw;

        const payload = buildPayload({
            titulo: ev.titulo,
            descripcion: ev.descripcion,
            tipo: ev.subcategoria,
            fechaInicio: nuevaInicio,
            fechaFin: nuevaFin,
            esTodoElDia: ev.es_todo_el_dia,
            colorHex: ev.color_hex || '#0070f3',
            esPrivado: ev.es_privado,
            prioridad: ev.prioridad,
            estado: ev.estado,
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

        try {
            await updateEvento(ev.uuid, payload);
            fetchEventos(currentDate, selectedCarreraId);
        } catch (error) {
            showToast({
                title: 'No se pudo reprogramar',
                body: extractApiErrorMessage(error, 'La nueva fecha no cumple las reglas del calendario.'),
                type: 'warning',
            });
            fetchEventos(currentDate, selectedCarreraId);
        }
    }, [currentDate, selectedCarreraId, fetchEventos, showToast]);

    useEffect(() => {
        let active = true;
        getCatalogoPlanificacion()
            .then(cat => {
                if (!active || !cat) return;
                setCarrerasUsuario(cat.carreras || []);
                setPlantillasCatalogo(cat.plantillas || []);
                setDocentesCatalogo(cat.docentes || []);
                setPeriodoActivo({ id: cat.id_periodo_activo, nombre: cat.nombre_periodo_activo });
            })
            .catch(() => {
                getCarrerasUsuario()
                    .then(data => { if (active) setCarrerasUsuario(data || []); })
                    .catch(() => { if (active) setCarrerasUsuario([]); });
            });
        return () => { active = false; };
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

    const filteredEventos = useMemo(() => {
        if (!selectedPlantillaCode) return eventos;
        if (selectedPlantillaCode === 'GENERAL') {
            return eventos.filter(ev => !ev.resource?.codigo_plantilla && ev.resource?.tipo_entidad_origen !== 'PEA');
        }
        return eventos.filter(ev => {
            const r = ev.resource;
            if (r?.codigo_plantilla) {
                return r.codigo_plantilla.toUpperCase() === selectedPlantillaCode.toUpperCase();
            }
            if (selectedPlantillaCode === 'PEA_OFICIAL' && r?.tipo_entidad_origen === 'PEA') {
                return true;
            }
            return false;
        });
    }, [eventos, selectedPlantillaCode]);

    const peaActivityCount = useMemo(
        () => filteredEventos.filter(ev => ev.resource?.tipo_entidad_origen === 'PEA').length,
        [filteredEventos]
    );

    const calendarVisibleEventos = useMemo(
        () => (showPeaActivity ? filteredEventos : filteredEventos.filter(ev => ev.resource?.tipo_entidad_origen !== 'PEA')),
        [filteredEventos, showPeaActivity]
    );

    const eventCountsByDate = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const ev of calendarVisibleEventos) {
            const dateStr = ev.resource?.fecha_inicio;
            if (dateStr) {
                counts[dateStr] = (counts[dateStr] || 0) + 1;
            }
        }
        return counts;
    }, [calendarVisibleEventos]);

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

    const hoy = startOfDay(new Date());
    const proximosEventos = [...calendarVisibleEventos]
        .filter(ev => {
            const fin = (ev.end as Date) || (ev.start as Date);
            return isAfter(fin, hoy) || format(fin, 'yyyy-MM-dd') === format(hoy, 'yyyy-MM-dd') || format(ev.start as Date, 'yyyy-MM-dd') === format(hoy, 'yyyy-MM-dd');
        })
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
        formCodigoPlantilla,
        setFormCodigoPlantilla,
        formDestinatarioCarreras,
        setFormDestinatarioCarreras,
        formDestinatarioDocentes,
        setFormDestinatarioDocentes,
        formParentContext,
        carrerasUsuario,
        plantillasCatalogo,
        docentesCatalogo,
        periodoActivo,
        selectedCarreraId,
        setSelectedCarreraId,
        selectedPlantillaCode,
        setSelectedPlantillaCode,
        canPublishInstituto,
        canCreateCoordinacion,
        canAssignDocentes,
        slotMenuState,
        closeSlotMenu,
        handleSelectSlotAlcance,
        resetForm,
        handleNewEventClick,
        handleOpenDesglose,
        handleSelectSlot,
        handleEditEventClick,
        handleSaveEvent,
        handleDeleteEvent,
        handleQuickComplete,
        handleEventDrop: handleEventMoveOrResize,
        handleEventResize: handleEventMoveOrResize,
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
