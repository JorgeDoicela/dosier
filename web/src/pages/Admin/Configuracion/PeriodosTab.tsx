import React from 'react';
import { Calendar, CheckCircle, XCircle, Edit2, Trash2, ChevronRight } from 'lucide-react';
import { useConfiguracion } from './useConfiguracion';
import type { PeriodoAcademico } from './useConfiguracion';

interface PeriodosTabProps {
    hook: ReturnType<typeof useConfiguracion>;
    setDetailItem: React.Dispatch<React.SetStateAction<{ type: 'linea' | 'periodo' | 'dominio' | 'indicador' | 'calendario'; data: any; } | null>>;
}

export const PeriodosTab: React.FC<PeriodosTabProps> = ({ hook, setDetailItem }) => {
    const {
        canManagePeriodos,
        periodosConfig,
        setPeriodosConfig,
        savingPeriodosConfig,
        handleSavePeriodosConfig,
        handleTogglePeriodoVisibilidad,
        filteredPeriodos,
        isPeriodoModalOpen,
        setIsPeriodoModalOpen,
        editingPeriodo,
        periodoForm,
        setPeriodoForm,
        handleOpenPeriodoModal,
        handleSavePeriodo,
        handleTogglePeriodo
    } = hook;

    return (
        <div className="w-full">
            {canManagePeriodos && (
                <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                    <div className="flex flex-wrap items-end gap-5">
                        <div className="space-y-1">
                            <label
                                htmlFor="max-periodos-visibles"
                                className="block text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400"
                            >
                                Límite visible en selectores (0 = sin límite)
                            </label>
                            <input
                                id="max-periodos-visibles"
                                type="number"
                                min={0}
                                max={50}
                                value={periodosConfig.maxPeriodosVisibles}
                                onChange={(e) => {
                                    const val = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                                    setPeriodosConfig({ ...periodosConfig, maxPeriodosVisibles: val });
                                }}
                                className="w-28 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                            />
                        </div>

                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300 pb-1.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={periodosConfig.mostrarFuturos}
                                onChange={(e) => setPeriodosConfig({ ...periodosConfig, mostrarFuturos: e.target.checked })}
                                className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3]"
                            />
                            <span>Mostrar períodos futuros en selectores</span>
                        </label>
                    </div>

                    <button
                        type="button"
                        disabled={savingPeriodosConfig}
                        onClick={() => handleSavePeriodosConfig()}
                        className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-40 cursor-pointer self-start lg:self-auto"
                    >
                        {savingPeriodosConfig ? 'Guardando...' : 'Guardar visibilidad'}
                    </button>
                </div>
            )}

            <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                    <tr className="bg-surface/50 border-b border-border-thin text-[10px] font-mono text-text-dim uppercase">
                        <th className="p-4 font-semibold tracking-widest">ID Período</th>
                        <th className="p-4 font-semibold tracking-widest">Detalle / Nombre</th>
                        <th className="p-4 font-semibold tracking-widest">Fecha Inicial</th>
                        <th className="p-4 font-semibold tracking-widest">Fecha Final</th>
                        <th className="p-4 font-semibold tracking-widest">Estado</th>
                        <th className="p-4 font-semibold tracking-widest">Selectores</th>
                        <th className="p-4 font-semibold tracking-widest text-right">Acciones</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-border-thin">
                    {filteredPeriodos.map((p: PeriodoAcademico) => (
                        <tr key={p.idPeriodo} className="hover:bg-surface/30 transition-colors group cursor-pointer" onClick={() => setDetailItem({ type: 'periodo', data: p })}>
                            <td className="p-4 text-xs font-mono font-medium text-text-main">
                                {p.idPeriodo}
                            </td>
                            <td className="p-4 text-sm font-medium text-text-main uppercase tracking-tight">
                                {p.detalle || 'N/A'}
                            </td>
                            <td className="p-4 text-xs text-text-dim font-mono">
                                {p.fechaInicial ? p.fechaInicial.split('T')[0] : 'N/A'}
                            </td>
                            <td className="p-4 text-xs text-text-dim font-mono">
                                {p.fechaFinal ? p.fechaFinal.split('T')[0] : 'N/A'}
                            </td>
                            <td className="p-4">
                                {p.activo ? (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                        Activo
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                                        Inactivo
                                    </span>
                                )}
                            </td>
                            <td className="p-4">
                                {p.habilitadoEnSelectores !== false ? (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                        Visible
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                        Oculto
                                    </span>
                                )}
                            </td>
                            <td className="p-4 text-right" onClick={(e) => e.stopPropagation()}>
                                {canManagePeriodos ? (
                                    <div className="flex justify-end items-center gap-2">
                                        {!p.activo && (
                                            <button
                                                type="button"
                                                disabled={savingPeriodosConfig}
                                                onClick={() => handleTogglePeriodoVisibilidad(p)}
                                                className="px-2.5 py-1 text-xs font-medium rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                                            >
                                                {p.habilitadoEnSelectores !== false ? 'Ocultar' : 'Habilitar'}
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleOpenPeriodoModal(p)}
                                            className="p-2 hover:bg-surface border border-transparent hover:border-border-thin rounded-md text-text-dim hover:text-text-main transition-all"
                                            title="Editar Período"
                                        >
                                            <Edit2 size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleTogglePeriodo(p)}
                                            className="p-2 hover:bg-surface border border-transparent hover:border-border-thin rounded-md text-text-dim hover:text-error transition-all"
                                            title="Activar/Desactivar"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                ) : (
                                    <span className="text-xs text-slate-400 dark:text-zinc-500">Solo lectura</span>
                                )}
                            </td>
                        </tr>
                    ))}
                    {filteredPeriodos.length === 0 && (
                        <tr>
                            <td colSpan={7} className="py-20 text-center text-text-dim text-xs font-mono uppercase">
                                No se encontraron períodos académicos registrados
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>

            {/* Periodo Modal */}
            {isPeriodoModalOpen && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200">
                    <div 
                        className="absolute inset-0 cursor-pointer"
                        onClick={() => setIsPeriodoModalOpen(false)}
                    />
                    <div className="relative w-full max-w-xl max-h-[90vh] bg-surface border border-border-thin rounded-xl shadow-2xl flex flex-col z-10 animate-in zoom-in-95 duration-200 overflow-hidden">
                        <div className="modal-header">
                            <div className="flex items-center gap-3">
                                <Calendar size={20} className="text-[#0070f3] dark:text-blue-400 shrink-0" />
                                <div>
                                    <h3 className="text-lg font-bold text-text-main uppercase tracking-tight">
                                        {editingPeriodo ? 'Editar Período Académico' : 'Nuevo Período Académico'}
                                    </h3>
                                    <p className="section-label text-text-dim">
                                        Calendario y asignaciones institucionales
                                    </p>
                                </div>
                            </div>
                            <button onClick={() => setIsPeriodoModalOpen(false)} className="text-text-dim hover:text-text-main transition-colors">
                                <ChevronRight size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSavePeriodo} className="flex-1 flex flex-col overflow-hidden">
                            <div className="modal-body space-y-6">
                                <div className="space-y-2">
                                    <label className="section-label text-text-dim">
                                        Identificador del Período
                                    </label>
                                    <input 
                                        required
                                        disabled={editingPeriodo !== null}
                                        type="text" 
                                        value={periodoForm.idPeriodo}
                                        onChange={(e) => setPeriodoForm({...periodoForm, idPeriodo: e.target.value})}
                                        className="input-vercel uppercase font-mono disabled:opacity-50"
                                        placeholder="Ej: 2026-A"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="section-label text-text-dim">
                                        Detalle / Nombre
                                    </label>
                                    <input 
                                        required
                                        type="text" 
                                        value={periodoForm.detalle}
                                        onChange={(e) => setPeriodoForm({...periodoForm, detalle: e.target.value})}
                                        className="input-vercel uppercase font-medium"
                                        placeholder="Ej: PERÍODO MAYO - OCTUBRE 2026"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <label className="section-label text-text-dim">
                                            Fecha de Inicio
                                        </label>
                                        <input 
                                            type="date" 
                                            value={periodoForm.fechaInicial}
                                            onChange={(e) => setPeriodoForm({...periodoForm, fechaInicial: e.target.value})}
                                            className="input-vercel"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="section-label text-text-dim">
                                            Fecha de Fin
                                        </label>
                                        <input 
                                            type="date" 
                                            value={periodoForm.fechaFinal}
                                            onChange={(e) => setPeriodoForm({...periodoForm, fechaFinal: e.target.value})}
                                            className="input-vercel"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="modal-footer">
                                <button 
                                    type="button"
                                    onClick={() => setIsPeriodoModalOpen(false)}
                                    className="btn-vercel-secondary"
                                >
                                    Cancelar
                                </button>
                                <button 
                                    type="submit"
                                    className="btn-vercel-primary"
                                >
                                    {editingPeriodo ? 'Guardar Cambios' : 'Crear Período'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
