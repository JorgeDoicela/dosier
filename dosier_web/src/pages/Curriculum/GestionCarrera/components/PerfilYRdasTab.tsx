import React, { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown, X } from 'lucide-react';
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

export const PerfilYRdasTab: React.FC<PerfilYRdasTabProps> = ({ resumen, onRefresh }) => {
    const { addToast } = useNotifications();
    const { confirm } = useConfirm();

    const [version, setVersion] = useState(resumen.perfil_egreso?.version ?? '1.0');
    const [descripcionGeneral, setDescripcionGeneral] = useState(resumen.perfil_egreso?.descripcion_general ?? '');
    const [savingPerfil, setSavingPerfil] = useState(false);

    // Modal de creación / edición de RDA
    const [modalOpen, setModalOpen] = useState(false);
    const [editingRda, setEditingRda] = useState<PerfilEgresoResultadoItem | null>(null);
    const [rdaCodigo, setRdaCodigo] = useState('');
    const [rdaDescripcion, setRdaDescripcion] = useState('');
    const [savingRda, setSavingRda] = useState(false);
    const [reordering, setReordering] = useState(false);

    useEffect(() => {
        setVersion(resumen.perfil_egreso?.version ?? '1.0');
        setDescripcionGeneral(resumen.perfil_egreso?.descripcion_general ?? '');
    }, [resumen.id_carrera, resumen.id_malla, resumen.perfil_egreso?.version, resumen.perfil_egreso?.descripcion_general]);

    const resultados = resumen.perfil_egreso?.resultados ?? [];

    const sugerirCodigo = () => {
        const prefijo = (resumen.codigo_carrera || 'CAR')
            .replace(/[^A-Za-z0-9]/g, '')
            .slice(0, 4)
            .toUpperCase();
        const siguiente = String(resultados.length + 1).padStart(2, '0');
        return `RDA-${prefijo}-${siguiente}`;
    };

    const handleGuardarPerfil = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!descripcionGeneral.trim()) {
            addToast('Campo requerido', 'Ingrese la descripción general del perfil de egreso.', 'warning');
            return;
        }
        setSavingPerfil(true);
        try {
            await carreraCurricularService.guardarPerfilEgreso({
                id_carrera: resumen.id_carrera,
                id_malla: resumen.id_malla,
                version: version.trim() || '1.0',
                descripcion_general: descripcionGeneral.trim(),
                activo: true
            });
            addToast('Perfil guardado', 'El perfil de egreso oficial de la carrera ha sido actualizado.', 'success');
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
        setEditingRda(null);
        setRdaCodigo(sugerirCodigo());
        setRdaDescripcion('');
        setModalOpen(true);
    };

    const openEditarRda = (rda: PerfilEgresoResultadoItem) => {
        setEditingRda(rda);
        setRdaCodigo(rda.codigo);
        setRdaDescripcion(rda.descripcion);
        setModalOpen(true);
    };

    const handleGuardarRda = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!rdaCodigo.trim() || !rdaDescripcion.trim()) {
            addToast('Datos incompletos', 'Complete el código y la descripción del resultado de aprendizaje.', 'warning');
            return;
        }

        setSavingRda(true);
        try {
            await carreraCurricularService.guardarResultadoPerfil(resumen.id_carrera, resumen.id_malla, {
                id_resultado_perfil: editingRda?.id_resultado_perfil ?? null,
                codigo: rdaCodigo.trim().toUpperCase(),
                descripcion: rdaDescripcion.trim(),
                orden: editingRda ? editingRda.orden : resultados.length + 1
            });
            addToast(
                editingRda ? 'RDA actualizado' : 'RDA agregado',
                `El resultado ${rdaCodigo.trim().toUpperCase()} fue guardado correctamente.`,
                'success'
            );
            setModalOpen(false);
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
            addToast('RDA eliminado', `Se eliminó ${rda.codigo} del perfil de egreso.`, 'success');
            await onRefresh();
        } catch {
            addToast('Error al eliminar', 'No se pudo eliminar el resultado de aprendizaje.', 'error');
        }
    };

    const handleMover = async (index: number, direction: -1 | 1) => {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= resultados.length || reordering) return;

        const next = [...resultados];
        const [moved] = next.splice(index, 1);
        next.splice(targetIndex, 0, moved);

        setReordering(true);
        try {
            await carreraCurricularService.reordenarResultadosPerfil(
                resumen.id_carrera,
                resumen.id_malla,
                next.map(r => r.id_resultado_perfil)
            );
            await onRefresh();
        } catch {
            addToast('Error', 'No se pudo actualizar el orden de los resultados.', 'error');
        } finally {
            setReordering(false);
        }
    };

    const conteoTributacionesPorRda = (idResultadoPerfil: number) =>
        resumen.tributaciones.filter(t => t.id_resultado_perfil === idResultadoPerfil).length;

    return (
        <div className="space-y-8">
            {/* Bloque 1: Perfil de Egreso Oficial */}
            <form
                onSubmit={handleGuardarPerfil}
                className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-5"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-zinc-800 pb-4">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                            Perfil de Egreso de la Carrera
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            Declaración institucional vigente para la malla {resumen.descripcion_malla}.
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
                            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">Versión</span>
                            <input
                                type="text"
                                value={version}
                                onChange={e => setVersion(e.target.value)}
                                maxLength={20}
                                className="w-20 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                placeholder="1.0"
                            />
                        </label>
                        <button
                            type="submit"
                            disabled={savingPerfil}
                            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-40 cursor-pointer"
                        >
                            {savingPerfil ? 'Guardando...' : 'Guardar perfil'}
                        </button>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor="perfil-descripcion"
                        className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                    >
                        Descripción general del perfil profesional de egreso
                    </label>
                    <textarea
                        id="perfil-descripcion"
                        rows={4}
                        value={descripcionGeneral}
                        onChange={e => setDescripcionGeneral(e.target.value)}
                        placeholder="Describa las competencias, capacidades técnicas y campo ocupacional del egresado según el proyecto de carrera aprobado por el CES..."
                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15 leading-relaxed"
                    />
                </div>
            </form>

            {/* Bloque 2: Resultados de Aprendizaje de la Carrera (RDAs) */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-slate-200/90 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                            Resultados de Aprendizaje de la Carrera (RDA)
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            Catálogo oficial que los docentes vinculan en la Sección D de sus PEAs.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={openNuevoRda}
                        className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer shrink-0"
                    >
                        Agregar RDA
                    </button>
                </div>

                {resultados.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                        <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                            Sin resultados de aprendizaje registrados
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                            Registre los resultados de aprendizaje del perfil de egreso de esta carrera para habilitar la matriz de tributación y la referencia oficial en los PEAs.
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                    <th className="py-3 pl-6 pr-3 w-20">Orden</th>
                                    <th className="py-3 px-3 w-36">Código</th>
                                    <th className="py-3 px-3">Descripción del Resultado de Aprendizaje</th>
                                    <th className="py-3 px-3 w-32 text-right">Asignaturas</th>
                                    <th className="py-3 pl-3 pr-6 w-40 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                                {resultados.map((rda, idx) => {
                                    const totalAsigs = conteoTributacionesPorRda(rda.id_resultado_perfil);
                                    return (
                                        <tr
                                            key={rda.id_resultado_perfil}
                                            className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/50 transition-colors align-top"
                                        >
                                            <td className="py-3.5 pl-6 pr-3">
                                                <div className="flex items-center gap-1">
                                                    <span className="font-mono text-slate-400 w-5">{idx + 1}</span>
                                                    <button
                                                        type="button"
                                                        disabled={idx === 0 || reordering}
                                                        onClick={() => handleMover(idx, -1)}
                                                        title="Subir"
                                                        className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 disabled:opacity-25 cursor-pointer"
                                                    >
                                                        <ArrowUp size={13} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={idx === resultados.length - 1 || reordering}
                                                        onClick={() => handleMover(idx, 1)}
                                                        title="Bajar"
                                                        className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 disabled:opacity-25 cursor-pointer"
                                                    >
                                                        <ArrowDown size={13} />
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-3 font-mono font-semibold text-slate-800 dark:text-zinc-200 whitespace-nowrap">
                                                {rda.codigo}
                                            </td>
                                            <td className="py-3.5 px-3 text-slate-700 dark:text-zinc-300 leading-relaxed">
                                                {rda.descripcion}
                                            </td>
                                            <td className="py-3.5 px-3 text-right font-mono text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                                                {totalAsigs} {totalAsigs === 1 ? 'materia' : 'materias'}
                                            </td>
                                            <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditarRda(rda)}
                                                        className="px-2.5 py-1 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                                    >
                                                        Editar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleEliminarRda(rda)}
                                                        className="px-2.5 py-1 text-xs font-medium rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900 transition-colors cursor-pointer"
                                                    >
                                                        Eliminar
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Modal Sólido Centrado para Crear / Editar RDA */}
            {modalOpen && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                    <div className="w-full max-w-xl bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden">
                        <div className="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                {editingRda ? `Editar resultado ${editingRda.codigo}` : 'Nuevo resultado de aprendizaje de carrera'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                aria-label="Cerrar"
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <form onSubmit={handleGuardarRda} className="p-6 space-y-4 bg-white dark:bg-zinc-950">
                            <div className="space-y-1.5">
                                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                                    Código del RDA
                                </label>
                                <input
                                    type="text"
                                    value={rdaCodigo}
                                    onChange={e => setRdaCodigo(e.target.value)}
                                    maxLength={50}
                                    required
                                    placeholder="Ej: RDA-SOF-01"
                                    className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                                    Descripción del resultado de aprendizaje
                                </label>
                                <textarea
                                    rows={4}
                                    value={rdaDescripcion}
                                    onChange={e => setRdaDescripcion(e.target.value)}
                                    required
                                    placeholder="Redacte el resultado de aprendizaje con verbo de acción medible (taxonomía de Bloom)..."
                                    className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15 leading-relaxed"
                                />
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
                                <button
                                    type="button"
                                    onClick={() => setModalOpen(false)}
                                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingRda}
                                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] disabled:opacity-40 cursor-pointer"
                                >
                                    {savingRda ? 'Guardando...' : editingRda ? 'Guardar cambios' : 'Agregar RDA'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
