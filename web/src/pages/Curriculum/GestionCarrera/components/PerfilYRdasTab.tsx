import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical } from 'lucide-react';
import {
    DndContext,
    DragOverlay,
    KeyboardSensor,
    PointerSensor,
    closestCenter,
    useSensor,
    useSensors,
    defaultDropAnimationSideEffects,
    type DragEndEvent,
    type DragStartEvent,
    type DropAnimation
} from '@dnd-kit/core';
import {
    SortableContext,
    arrayMove,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
    carreraCurricularService,
    type GobernanzaCarreraResumenDto,
    type PerfilEgresoResultadoItem
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';
import { useConfirm } from '../../../../api/ConfirmContext';

interface PerfilYRdasTabProps {
    resumen: GobernanzaCarreraResumenDto;
    onRefresh: () => Promise<void>;
}

const dropAnimation: DropAnimation = {
    sideEffects: defaultDropAnimationSideEffects({
        styles: {
            active: {
                opacity: '0.35'
            }
        }
    })
};

interface AutoGrowTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
    value: string;
}

/**
 * Campo multilínea sin tirador manual de redimensión (`resize-none`) que ajusta
 * su altura automáticamente al contenido para evitar scroll interno y deformación.
 */
const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({ value, className = '', rows = 2, ...props }) => {
    const ref = useRef<HTMLTextAreaElement>(null);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
    }, [value]);

    return (
        <textarea
            ref={ref}
            rows={rows}
            value={value}
            className={`resize-none overflow-hidden focus:outline-none focus-visible:outline-none ${className}`}
            {...props}
        />
    );
};

interface SortableRdaRowProps {
    rda: PerfilEgresoResultadoItem;
    index: number;
    disabledDrag: boolean;
    onEdit: (rda: PerfilEgresoResultadoItem) => void;
    onDelete: (rda: PerfilEgresoResultadoItem) => void;
}

const SortableRdaRow: React.FC<SortableRdaRowProps> = ({
    rda,
    index,
    disabledDrag,
    onEdit,
    onDelete
}) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging
    } = useSortable({
        id: rda.id_resultado_perfil,
        disabled: disabledDrag
    });

    const style: React.CSSProperties = {
        transform: CSS.Translate.toString(transform),
        transition: transition || 'transform 200ms cubic-bezier(0.2, 0, 0, 1)'
    };

    return (
        <tr
            ref={setNodeRef}
            style={style}
            className={`transition-colors align-top ${
                isDragging
                    ? 'opacity-30 bg-slate-100/80 dark:bg-zinc-900/80'
                    : 'hover:bg-slate-50/70 dark:hover:bg-zinc-900/50'
            }`}
        >
            <td className="py-3.5 pl-6 pr-3">
                <button
                    type="button"
                    {...attributes}
                    {...listeners}
                    disabled={disabledDrag}
                    title="Arrastra para reordenar"
                    style={{ touchAction: 'none' }}
                    className={`inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 select-none ${
                        disabledDrag ? 'opacity-40 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                    }`}
                >
                    <GripVertical size={14} />
                    <span className="font-mono text-xs">{index + 1}</span>
                </button>
            </td>
            <td className="py-3.5 px-3 font-mono font-semibold text-slate-800 dark:text-zinc-200 whitespace-nowrap">
                {rda.codigo}
            </td>
            <td className="py-3.5 px-3 text-slate-700 dark:text-zinc-300 leading-relaxed">
                {rda.descripcion}
            </td>
            <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                <div className="inline-flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => onEdit(rda)}
                        className="btn-vercel-secondary !px-2.5 !py-1"
                    >
                        Editar
                    </button>
                    <button
                        type="button"
                        onClick={() => onDelete(rda)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900 transition-colors cursor-pointer"
                    >
                        Eliminar
                    </button>
                </div>
            </td>
        </tr>
    );
};

export const PerfilYRdasTab: React.FC<PerfilYRdasTabProps> = ({ resumen, onRefresh }) => {
    const { addToast } = useNotifications();
    const { confirm } = useConfirm();

    // Edición inline del perfil de egreso
    const [editingPerfil, setEditingPerfil] = useState(false);
    const [descripcionGeneral, setDescripcionGeneral] = useState(resumen.perfil_egreso?.descripcion_general ?? '');
    const [savingPerfil, setSavingPerfil] = useState(false);

    // Lista optimista para drag-and-drop fluido
    const [orderedResultados, setOrderedResultados] = useState<PerfilEgresoResultadoItem[]>(
        resumen.perfil_egreso?.resultados ?? []
    );
    const [activeDragId, setActiveDragId] = useState<number | null>(null);

    // Edición / creación inline de resultados de aprendizaje (sin modal)
    const [editingRdaId, setEditingRdaId] = useState<number | null>(null);
    const [creatingRda, setCreatingRda] = useState(false);
    const [rdaCodigo, setRdaCodigo] = useState('');
    const [rdaDescripcion, setRdaDescripcion] = useState('');
    const [savingRda, setSavingRda] = useState(false);
    const [reordering, setReordering] = useState(false);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: { distance: 4 }
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates
        })
    );

    useEffect(() => {
        setDescripcionGeneral(resumen.perfil_egreso?.descripcion_general ?? '');
        setOrderedResultados(resumen.perfil_egreso?.resultados ?? []);
        setEditingPerfil(false);
        setEditingRdaId(null);
        setCreatingRda(false);
    }, [
        resumen.id_carrera,
        resumen.id_malla,
        resumen.perfil_egreso?.descripcion_general,
        resumen.perfil_egreso?.resultados
    ]);

    const perfilActual = resumen.perfil_egreso?.descripcion_general?.trim() ?? '';

    const sugerirCodigo = () => {
        const alias = (resumen.datos_sigafi?.alias_carrera ?? '')
            .replace(/[^A-Za-z0-9]/g, '')
            .toUpperCase();
        const prefijoExistente = orderedResultados
            .map(r => r.codigo.match(/^RDA-([A-Za-z0-9]+)-\d+$/)?.[1])
            .find(Boolean);
        const prefijo = alias || prefijoExistente || 'CAR';

        const maxNumero = orderedResultados.reduce((max, r) => {
            const match = r.codigo.match(/(\d+)$/);
            const num = match ? Number(match[1]) : 0;
            return num > max ? num : max;
        }, orderedResultados.length);

        const siguiente = String(maxNumero + 1).padStart(2, '0');
        return `RDA-${prefijo}-${siguiente}`;
    };

    const handleCancelarPerfil = () => {
        setDescripcionGeneral(resumen.perfil_egreso?.descripcion_general ?? '');
        setEditingPerfil(false);
    };

    const handleGuardarPerfil = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingPerfil) return;
        if (!descripcionGeneral.trim()) {
            addToast('Campo requerido', 'Ingrese la descripción general del perfil de egreso.', 'warning');
            return;
        }
        setSavingPerfil(true);
        try {
            await carreraCurricularService.guardarPerfilEgreso({
                id_carrera: resumen.id_carrera,
                id_malla: resumen.id_malla,
                descripcion_general: descripcionGeneral.trim(),
                activo: true
            });
            addToast('Perfil guardado', 'El perfil de egreso oficial de la carrera ha sido actualizado.', 'success');
            setEditingPerfil(false);
            await onRefresh();
        } catch (err: unknown) {
            const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
                || 'No se pudo guardar el perfil de egreso.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSavingPerfil(false);
        }
    };

    const openNuevoRda = () => {
        setEditingRdaId(null);
        setRdaCodigo(sugerirCodigo());
        setRdaDescripcion('');
        setCreatingRda(true);
    };

    const openEditarRda = (rda: PerfilEgresoResultadoItem) => {
        setCreatingRda(false);
        setEditingRdaId(rda.id_resultado_perfil);
        setRdaCodigo(rda.codigo);
        setRdaDescripcion(rda.descripcion);
    };

    const cancelRdaInline = () => {
        setEditingRdaId(null);
        setCreatingRda(false);
        setRdaCodigo('');
        setRdaDescripcion('');
    };

    const handleGuardarRda = async (rdaExistente?: PerfilEgresoResultadoItem) => {
        if (!rdaCodigo.trim() || !rdaDescripcion.trim()) {
            addToast('Datos incompletos', 'Complete el código y la descripción del resultado de aprendizaje.', 'warning');
            return;
        }

        setSavingRda(true);
        try {
            await carreraCurricularService.guardarResultadoPerfil(resumen.id_carrera, resumen.id_malla, {
                id_resultado_perfil: rdaExistente?.id_resultado_perfil ?? null,
                codigo: rdaCodigo.trim().toUpperCase(),
                descripcion: rdaDescripcion.trim(),
                orden: rdaExistente ? rdaExistente.orden : orderedResultados.length + 1
            });
            addToast(
                rdaExistente ? 'Resultado actualizado' : 'Resultado agregado',
                `El resultado ${rdaCodigo.trim().toUpperCase()} fue guardado correctamente.`,
                'success'
            );
            cancelRdaInline();
            await onRefresh();
        } catch (err: unknown) {
            const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
                || 'No se pudo guardar el resultado de aprendizaje.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSavingRda(false);
        }
    };

    const handleEliminarRda = async (rda: PerfilEgresoResultadoItem) => {
        const ok = await confirm({
            title: `Eliminar ${rda.codigo}`,
            message: 'Se eliminará este resultado de aprendizaje del perfil de egreso y sus vínculos en la matriz de tributación. Los PEAs ya generados conservan su snapshot.',
            confirmText: 'Eliminar',
            cancelText: 'Cancelar',
            type: 'danger'
        });
        if (!ok) return;

        try {
            await carreraCurricularService.eliminarResultadoPerfil(rda.id_resultado_perfil);
            addToast('Resultado eliminado', `Se eliminó ${rda.codigo} del perfil de egreso.`, 'success');
            if (editingRdaId === rda.id_resultado_perfil) cancelRdaInline();
            await onRefresh();
        } catch {
            addToast('Error al eliminar', 'No se pudo eliminar el resultado de aprendizaje.', 'error');
        }
    };

    const handleDragStart = (event: DragStartEvent) => {
        setActiveDragId(Number(event.active.id));
    };

    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event;
        setActiveDragId(null);

        if (!over || active.id === over.id || reordering) return;

        const oldIndex = orderedResultados.findIndex(r => r.id_resultado_perfil === Number(active.id));
        const newIndex = orderedResultados.findIndex(r => r.id_resultado_perfil === Number(over.id));
        if (oldIndex === -1 || newIndex === -1) return;

        const previous = orderedResultados;
        const reordered = arrayMove(orderedResultados, oldIndex, newIndex);
        setOrderedResultados(reordered);

        setReordering(true);
        try {
            await carreraCurricularService.reordenarResultadosPerfil(
                resumen.id_carrera,
                resumen.id_malla,
                reordered.map(r => r.id_resultado_perfil)
            );
            await onRefresh();
        } catch {
            setOrderedResultados(previous);
            addToast('Error', 'No se pudo actualizar el orden de los resultados.', 'error');
        } finally {
            setReordering(false);
        }
    };

    const activeDragIndex = activeDragId !== null
        ? orderedResultados.findIndex(r => r.id_resultado_perfil === activeDragId)
        : -1;
    const activeDragItem = activeDragIndex !== -1 ? orderedResultados[activeDragIndex] : null;
    const disableDrag = editingRdaId !== null || creatingRda || reordering;

    if (!resumen.id_malla || resumen.id_malla <= 0) {
        return (
            <div className="bento-card static p-8 text-center space-y-2">
                <p className="text-sm font-medium text-text-main">
                    Esta carrera aún no tiene una malla curricular registrada
                </p>
                <p className="text-xs text-text-dim max-w-md mx-auto">
                    Para definir el perfil de egreso y los resultados de aprendizaje de la carrera, primero cree una malla curricular desde el botón «Nueva malla».
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Bloque 1: Perfil de Egreso Oficial (Solo lectura por defecto, edición inline) */}
            <form
                onSubmit={handleGuardarPerfil}
                className="bento-card static p-6 space-y-4"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-zinc-800 pb-4">
                    <h2 className="text-base font-semibold text-text-main">
                        Perfil de Egreso de la Carrera
                    </h2>
                    <div className="flex items-center gap-2 shrink-0">
                        {editingPerfil ? (
                            <>
                                <button
                                    key="btn-cancelar-perfil"
                                    type="button"
                                    onClick={handleCancelarPerfil}
                                    disabled={savingPerfil}
                                    className="btn-vercel-secondary"
                                >
                                    Cancelar
                                </button>
                                <button
                                    key="btn-guardar-perfil"
                                    type="submit"
                                    disabled={savingPerfil}
                                    className="btn-brand disabled:opacity-40"
                                >
                                    {savingPerfil ? 'Guardando...' : 'Guardar'}
                                </button>
                            </>
                        ) : (
                            <button
                                key="btn-editar-perfil"
                                type="button"
                                onClick={e => {
                                    e.preventDefault();
                                    setEditingPerfil(true);
                                }}
                                className="btn-vercel-secondary"
                            >
                                Editar
                            </button>
                        )}
                    </div>
                </div>

                {editingPerfil ? (
                    <div className="space-y-1.5">
                        <label
                            htmlFor="perfil-descripcion"
                            className="block text-xs font-medium text-text-main"
                        >
                            Descripción general del perfil profesional de egreso
                        </label>
                        <AutoGrowTextarea
                            id="perfil-descripcion"
                            rows={3}
                            autoFocus
                            value={descripcionGeneral}
                            onChange={e => setDescripcionGeneral(e.target.value)}
                            placeholder="Describa las competencias, capacidades técnicas y campo ocupacional del egresado según el proyecto de carrera aprobado por el CES..."
                            className="input-vercel !text-xs sm:!text-sm leading-relaxed"
                        />
                    </div>
                ) : perfilActual ? (
                    <p className="text-xs sm:text-sm text-text-main leading-relaxed whitespace-pre-line">
                        {perfilActual}
                    </p>
                ) : (
                    <p className="text-xs text-text-dim">
                        No se ha registrado una declaración de perfil de egreso para esta malla. Haz clic en Editar para definirlo.
                    </p>
                )}
            </form>

            {/* Bloque 2: Resultados de Aprendizaje de la Carrera (Drag-and-drop fluido + edición inline) */}
            <div className="bento-card static overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-slate-200/90 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                    <h2 className="text-base font-semibold text-text-main">
                        Resultados de Aprendizaje de la Carrera
                    </h2>
                    <button
                        type="button"
                        onClick={openNuevoRda}
                        disabled={creatingRda}
                        className="btn-brand disabled:opacity-40 shrink-0"
                    >
                        Agregar resultado
                    </button>
                </div>

                {orderedResultados.length === 0 && !creatingRda ? (
                    <div className="p-8 text-center space-y-2">
                        <p className="text-sm font-medium text-text-main">
                            Sin resultados de aprendizaje registrados
                        </p>
                        <p className="text-xs text-text-dim max-w-md mx-auto">
                            Registre los resultados de aprendizaje del perfil de egreso de esta carrera para habilitar la matriz de tributación y la referencia oficial en los PEAs.
                        </p>
                    </div>
                ) : (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                        onDragCancel={() => setActiveDragId(null)}
                    >
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                        <th className="py-3 pl-6 pr-3 w-20">Orden</th>
                                        <th className="py-3 px-3 w-40">Código</th>
                                        <th className="py-3 px-3">Descripción del Resultado de Aprendizaje</th>
                                        <th className="py-3 pl-3 pr-6 w-44 text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                                    <SortableContext
                                        items={orderedResultados.map(r => r.id_resultado_perfil)}
                                        strategy={verticalListSortingStrategy}
                                    >
                                        {orderedResultados.map((rda, idx) => {
                                            const isEditing = editingRdaId === rda.id_resultado_perfil;

                                            if (isEditing) {
                                                return (
                                                    <tr
                                                        key={rda.id_resultado_perfil}
                                                        className="bg-blue-50/40 dark:bg-blue-950/20 align-top"
                                                    >
                                                        <td className="py-3.5 pl-6 pr-3 font-mono text-slate-400">
                                                            {idx + 1}
                                                        </td>
                                                        <td className="py-3 px-3">
                                                            <input
                                                                type="text"
                                                                value={rdaCodigo}
                                                                onChange={e => setRdaCodigo(e.target.value)}
                                                                maxLength={50}
                                                                placeholder="Ej: RDA-SOF-01"
                                                                className="input-vercel !text-xs font-mono"
                                                            />
                                                        </td>
                                                        <td className="py-3 px-3">
                                                            <AutoGrowTextarea
                                                                rows={2}
                                                                autoFocus
                                                                value={rdaDescripcion}
                                                                onChange={e => setRdaDescripcion(e.target.value)}
                                                                placeholder="Redacte el resultado de aprendizaje con verbo de acción medible..."
                                                                className="input-vercel !text-xs leading-relaxed"
                                                            />
                                                        </td>
                                                        <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                                                            <div className="inline-flex items-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={cancelRdaInline}
                                                                    disabled={savingRda}
                                                                    className="btn-vercel-secondary !px-2.5 !py-1"
                                                                >
                                                                    Cancelar
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleGuardarRda(rda)}
                                                                    disabled={savingRda}
                                                                    className="btn-brand !px-2.5 !py-1 disabled:opacity-40"
                                                                >
                                                                    {savingRda ? 'Guardando...' : 'Guardar'}
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            }

                                            return (
                                                <SortableRdaRow
                                                    key={rda.id_resultado_perfil}
                                                    rda={rda}
                                                    index={idx}
                                                    disabledDrag={disableDrag}
                                                    onEdit={openEditarRda}
                                                    onDelete={handleEliminarRda}
                                                />
                                            );
                                        })}
                                    </SortableContext>

                                    {creatingRda && (
                                        <tr className="bg-blue-50/40 dark:bg-blue-950/20 align-top">
                                            <td className="py-3.5 pl-6 pr-3 font-mono text-slate-400">
                                                {orderedResultados.length + 1}
                                            </td>
                                            <td className="py-3 px-3">
                                                <input
                                                    type="text"
                                                    value={rdaCodigo}
                                                    onChange={e => setRdaCodigo(e.target.value)}
                                                    maxLength={50}
                                                    placeholder="Ej: RDA-SOF-01"
                                                    className="input-vercel !text-xs font-mono"
                                                />
                                            </td>
                                            <td className="py-3 px-3">
                                                <AutoGrowTextarea
                                                    rows={2}
                                                    autoFocus
                                                    value={rdaDescripcion}
                                                    onChange={e => setRdaDescripcion(e.target.value)}
                                                    placeholder="Redacte el resultado de aprendizaje con verbo de acción medible (taxonomía de Bloom)..."
                                                    className="input-vercel !text-xs leading-relaxed"
                                                />
                                            </td>
                                            <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={cancelRdaInline}
                                                        disabled={savingRda}
                                                        className="btn-vercel-secondary !px-2.5 !py-1"
                                                    >
                                                        Cancelar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleGuardarRda()}
                                                        disabled={savingRda}
                                                        className="btn-brand !px-2.5 !py-1 disabled:opacity-40"
                                                    >
                                                        {savingRda ? 'Guardando...' : 'Guardar'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {createPortal(
                            <DragOverlay dropAnimation={dropAnimation}>
                                {activeDragItem && (
                                    <div
                                        className="flex items-center gap-4 px-6 py-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-[#0070f3]/40 shadow-2xl text-xs rotate-[-0.6deg] scale-[1.01] pointer-events-none"
                                        style={{ minWidth: 520, maxWidth: 960 }}
                                    >
                                        <span className="inline-flex items-center gap-1.5 text-[#0070f3] shrink-0">
                                            <GripVertical size={14} />
                                            <span className="font-mono font-semibold">{activeDragIndex + 1}</span>
                                        </span>
                                        <span className="font-mono font-semibold text-slate-800 dark:text-zinc-200 whitespace-nowrap shrink-0">
                                            {activeDragItem.codigo}
                                        </span>
                                        <span className="text-slate-700 dark:text-zinc-300 leading-relaxed flex-1">
                                            {activeDragItem.descripcion}
                                        </span>
                                    </div>
                                )}
                            </DragOverlay>,
                            document.body
                        )}
                    </DndContext>
                )}
            </div>
        </div>
    );
};
