import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronDown, Search } from 'lucide-react';
import {
    COLORES_OPCIONES,
    type CalendarioCarrera,
    type CalendarioPlantilla,
    type CalendarioDocente,
} from '../../../services/calendarioService';
import type { EventoAlcance, ParentEventContext } from '../hooks/useCalendarioEvents';
import './EventoDrawers.css';

interface EventoFormDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    isEditing: boolean;
    handleSaveEvent: (e: React.FormEvent) => void;
    formTitulo: string;
    setFormTitulo: (v: string) => void;
    formDescripcion: string;
    setFormDescripcion: (v: string) => void;
    formTipo: string;
    setFormTipo: (v: string) => void;
    formColorHex: string;
    setFormColorHex: (v: string) => void;
    formFechaInicio: string;
    setFormFechaInicio: (v: string) => void;
    formFechaFin: string;
    setFormFechaFin: (v: string) => void;
    formPrioridad: string;
    setFormPrioridad: (v: string) => void;
    formEstado: string;
    setFormEstado: (v: string) => void;
    formAlertaDias: number | '';
    setFormAlertaDias: (v: number | '') => void;
    formRecurrenciaAnual: boolean;
    setFormRecurrenciaAnual: (v: boolean) => void;
    formEsPrivado: boolean;
    setFormEsPrivado: (v: boolean) => void;
    formEsNormativo?: boolean;
    setFormEsNormativo?: (v: boolean) => void;
    formRolesVisibles?: string;
    setFormRolesVisibles?: (v: string) => void;
    formAlcance: EventoAlcance;
    aplicarAlcanceDefaults: (alcance: EventoAlcance) => void;
    formIdCarrera: number | null;
    setFormIdCarrera: (id: number | null) => void;
    formCodigoPlantilla?: string;
    setFormCodigoPlantilla?: (v: string) => void;
    formDestinatarioCarreras?: number[];
    setFormDestinatarioCarreras?: (ids: number[]) => void;
    formDestinatarioDocentes?: string[];
    setFormDestinatarioDocentes?: (ids: string[]) => void;
    formParentContext?: ParentEventContext | null;
    carrerasUsuario: CalendarioCarrera[];
    plantillasCatalogo?: CalendarioPlantilla[];
    docentesCatalogo?: CalendarioDocente[];
    canPublishInstituto: boolean;
    canCreateCoordinacion: boolean;
    canAssignDocentes?: boolean;
}

export const EventoFormDrawer: React.FC<EventoFormDrawerProps> = ({
    isOpen,
    onClose,
    isEditing,
    handleSaveEvent,
    formTitulo,
    setFormTitulo,
    formDescripcion,
    setFormDescripcion,
    formTipo,
    setFormTipo,
    formColorHex,
    setFormColorHex,
    formFechaInicio,
    setFormFechaInicio,
    formFechaFin,
    setFormFechaFin,
    formPrioridad,
    setFormPrioridad,
    formEstado,
    setFormEstado,
    formAlertaDias,
    setFormAlertaDias,
    formRecurrenciaAnual,
    setFormRecurrenciaAnual,
    formAlcance,
    aplicarAlcanceDefaults,
    formIdCarrera,
    setFormIdCarrera,
    formCodigoPlantilla = '',
    setFormCodigoPlantilla = () => {},
    formDestinatarioCarreras = [],
    setFormDestinatarioCarreras = () => {},
    formDestinatarioDocentes = [],
    setFormDestinatarioDocentes = () => {},
    formParentContext = null,
    carrerasUsuario,
    plantillasCatalogo = [],
    docentesCatalogo = [],
    canPublishInstituto,
    canCreateCoordinacion,
    canAssignDocentes = false,
}) => {
    const [showOpciones, setShowOpciones] = useState(false);
    const [docenteSearch, setDocenteSearch] = useState('');

    useEffect(() => {
        if (isOpen) {
            setShowOpciones(isEditing);
            setDocenteSearch('');
        }
    }, [isOpen, isEditing]);

    const docentesFiltrados = useMemo(() => {
        const q = docenteSearch.trim().toLowerCase();
        return docentesCatalogo.filter(d => {
            if (formIdCarrera && d.id_carrera !== formIdCarrera) return false;
            if (!q) return true;
            return d.nombre.toLowerCase().includes(q) || d.id_sigafi.toLowerCase().includes(q);
        });
    }, [docentesCatalogo, formIdCarrera, docenteSearch]);

    if (!isOpen) return null;

    const isDesglose = Boolean(formParentContext && !isEditing);
    const fechaTecho = formParentContext?.fechaTecho || undefined;

    const toggleCarreraDestinataria = (idCarrera: number) => {
        if (formDestinatarioCarreras.includes(idCarrera)) {
            setFormDestinatarioCarreras(formDestinatarioCarreras.filter(c => c !== idCarrera));
        } else {
            setFormDestinatarioCarreras([...formDestinatarioCarreras, idCarrera]);
        }
    };

    const toggleDocenteDestinatario = (idSigafi: string) => {
        if (formDestinatarioDocentes.includes(idSigafi)) {
            setFormDestinatarioDocentes(formDestinatarioDocentes.filter(d => d !== idSigafi));
        } else {
            setFormDestinatarioDocentes([...formDestinatarioDocentes, idSigafi]);
        }
    };

    const alcanceConfig =
        formAlcance === 'instituto'
            ? { label: 'Todo el instituto', dotClass: 'bg-emerald-600', desc: 'Visible para todo el ISTPET' }
            : formAlcance === 'docente'
                ? { label: 'Docentes específicos', dotClass: 'bg-violet-500', desc: 'Visible únicamente para los docentes seleccionados y coordinación' }
                : formAlcance === 'carrera'
                    ? {
                        label: 'Toda la carrera',
                        dotClass: 'bg-[#0070f3]',
                        desc: carrerasUsuario.length === 1
                            ? carrerasUsuario[0].nombre
                            : 'Visible para docentes y coordinación de carrera',
                    }
                    : {
                        label: canPublishInstituto ? 'Coordinadores de carrera' : 'Gestión de coordinación',
                        dotClass: 'bg-amber-500',
                        desc: canPublishInstituto
                            ? 'Directriz o plazo dirigido a coordinadores (oculto a docentes)'
                            : 'Visible para coordinación y Coordinación Académica (oculto a docentes)',
                    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200">
            <button
                type="button"
                aria-label="Cerrar formulario de evento"
                className="absolute inset-0 cursor-pointer bg-transparent border-0"
                onClick={onClose}
            />

            <form
                onSubmit={handleSaveEvent}
                className="relative w-full max-w-2xl max-h-[90vh] bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl flex flex-col z-10 animate-in zoom-in-95 duration-200 overflow-hidden"
            >
                <div className="flex items-center justify-between px-8 py-5 border-b border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                    <div>
                        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-100 font-sans">
                            {isDesglose ? 'Asignar fecha a docentes' : isEditing ? 'Editar evento' : 'Nuevo evento o plazo'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 flex items-center gap-1.5">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${alcanceConfig.dotClass}`} />
                            <span className="font-semibold text-slate-700 dark:text-zinc-200">{alcanceConfig.label}</span>
                            <span aria-hidden="true">·</span>
                            <span>{alcanceConfig.desc}</span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar formulario"
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-8 space-y-5 bg-white dark:bg-zinc-950">
                    {/* Banner de techo en cascada */}
                    {formParentContext && (
                        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-zinc-900 space-y-1">
                            <p className="text-[11px] font-mono uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                Plazo superior asignado
                            </p>
                            <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                {formParentContext.titulo}
                            </p>
                            {formParentContext.fechaTecho && (
                                <p className="text-xs text-slate-600 dark:text-zinc-300">
                                    Fecha techo máxima permitida: <span className="font-mono font-semibold">{formParentContext.fechaTecho}</span>
                                </p>
                            )}
                        </div>
                    )}

                    {/* Alcance */}
                    <div className="space-y-1.5">
                        <span className="section-label block">
                            {isDesglose ? 'Destinatarios de la asignación' : 'Alcance de visibilidad'}
                        </span>
                        <div className="flex flex-wrap gap-2">
                            {!isDesglose && canPublishInstituto && (
                                <button
                                    type="button"
                                    onClick={() => aplicarAlcanceDefaults('instituto')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                        formAlcance === 'instituto'
                                            ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                                    }`}
                                >
                                    Todo el instituto
                                </button>
                            )}
                            {!isDesglose && canCreateCoordinacion && (
                                <button
                                    type="button"
                                    onClick={() => aplicarAlcanceDefaults('coordinacion')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                        formAlcance === 'coordinacion'
                                            ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                                    }`}
                                >
                                    {canPublishInstituto ? 'Coordinadores de carrera' : 'Gestión de coordinación'}
                                </button>
                            )}
                            {carrerasUsuario.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => aplicarAlcanceDefaults('carrera')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                        formAlcance === 'carrera'
                                            ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                                    }`}
                                >
                                    Toda la carrera
                                </button>
                            )}
                            {canAssignDocentes && (
                                <button
                                    type="button"
                                    onClick={() => aplicarAlcanceDefaults('docente')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                        formAlcance === 'docente'
                                            ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                                    }`}
                                >
                                    Docentes específicos
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Selector de documento vinculado (opcional) */}
                    {!isDesglose && (
                        <div className="space-y-1">
                            <label htmlFor="evento-codigo-plantilla" className="section-label mb-1.5 block">Documento vinculado (opcional)</label>
                            <select
                                id="evento-codigo-plantilla"
                                value={formCodigoPlantilla}
                                onChange={(e) => {
                                    const code = e.target.value;
                                    setFormCodigoPlantilla(code);
                                    if (code && !formTitulo.trim()) {
                                        const found = plantillasCatalogo.find(p => p.codigo === code);
                                        if (found) setFormTitulo(`Entrega: ${found.nombre}`);
                                    }
                                }}
                                className="input-vercel text-xs bg-white dark:bg-zinc-950"
                            >
                                <option value="">Ninguno (reunión, hito o actividad general)</option>
                                {plantillasCatalogo.map(p => (
                                    <option key={p.codigo} value={p.codigo}>
                                        {p.nombre}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* Selección de carreras múltiples para Coordinación Académica -> Coordinadores de Carrera */}
                    {formAlcance === 'coordinacion' && canPublishInstituto && carrerasUsuario.length > 0 && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="section-label block">
                                    Carreras destinatarias (vacío = todas las carreras)
                                </span>
                                {formDestinatarioCarreras.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setFormDestinatarioCarreras([])}
                                        className="text-xs text-[#0070f3] hover:underline cursor-pointer"
                                    >
                                        Limpiar selección ({formDestinatarioCarreras.length})
                                    </button>
                                )}
                            </div>
                            <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 divide-y divide-slate-100 dark:divide-zinc-800">
                                {carrerasUsuario.map(c => {
                                    const checked = formDestinatarioCarreras.includes(c.id_carrera);
                                    return (
                                        <label
                                            key={c.id_carrera}
                                            className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleCarreraDestinataria(c.id_carrera)}
                                                className="w-3.5 h-3.5 accent-[#0070f3] cursor-pointer"
                                            />
                                            <span>{c.nombre}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Selector de carrera única (para Toda la carrera, Docentes específicos o Gestión interna de Coord. Carrera) */}
                    {(formAlcance === 'carrera' || formAlcance === 'docente' || (formAlcance === 'coordinacion' && !canPublishInstituto)) && carrerasUsuario.length > 1 && (
                        <div>
                            <label htmlFor="evento-id-carrera" className="section-label mb-1.5 block">
                                Carrera {formAlcance === 'carrera' || formAlcance === 'docente' ? '*' : '(opcional)'}
                            </label>
                            <select
                                id="evento-id-carrera"
                                value={formIdCarrera ?? ''}
                                onChange={(e) => {
                                    setFormIdCarrera(e.target.value ? Number(e.target.value) : null);
                                    setFormDestinatarioDocentes([]);
                                }}
                                required={formAlcance === 'carrera' || formAlcance === 'docente'}
                                className="input-vercel text-xs bg-white dark:bg-zinc-950"
                            >
                                <option value="">
                                    {formAlcance === 'coordinacion' ? 'Sin carrera específica (gestión general)' : 'Selecciona una carrera...'}
                                </option>
                                {carrerasUsuario.map((c) => (
                                    <option key={c.id_carrera} value={c.id_carrera}>
                                        {c.nombre}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* Selector multi-docente */}
                    {formAlcance === 'docente' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="section-label block">
                                    Docentes destinatarios * ({formDestinatarioDocentes.length} seleccionado{formDestinatarioDocentes.length !== 1 ? 's' : ''})
                                </span>
                                {docentesFiltrados.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (formDestinatarioDocentes.length === docentesFiltrados.length) {
                                                setFormDestinatarioDocentes([]);
                                            } else {
                                                setFormDestinatarioDocentes(docentesFiltrados.map(d => d.id_sigafi));
                                            }
                                        }}
                                        className="text-xs text-[#0070f3] hover:underline cursor-pointer"
                                    >
                                        {formDestinatarioDocentes.length === docentesFiltrados.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                                    </button>
                                )}
                            </div>
                            <div className="relative">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={docenteSearch}
                                    onChange={(e) => setDocenteSearch(e.target.value)}
                                    placeholder="Buscar docente por nombre o cédula..."
                                    className="input-vercel text-xs pl-8"
                                />
                            </div>
                            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 divide-y divide-slate-100 dark:divide-zinc-800">
                                {docentesFiltrados.length === 0 ? (
                                    <p className="px-3 py-3 text-xs text-slate-500 dark:text-zinc-400">
                                        No se encontraron docentes activos para esta carrera en el período actual.
                                    </p>
                                ) : (
                                    docentesFiltrados.map(d => {
                                        const checked = formDestinatarioDocentes.includes(d.id_sigafi);
                                        return (
                                            <label
                                                key={`${d.id_carrera}-${d.id_sigafi}`}
                                                className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
                                            >
                                                <span className="flex items-center gap-2.5 min-w-0">
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => toggleDocenteDestinatario(d.id_sigafi)}
                                                        className="w-3.5 h-3.5 accent-[#0070f3] cursor-pointer shrink-0"
                                                    />
                                                    <span className="truncate">{d.nombre}</span>
                                                </span>
                                                <span className="font-mono text-[11px] text-slate-400 shrink-0">{d.id_sigafi}</span>
                                            </label>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}

                    {/* Título */}
                    <div className="space-y-1">
                        <label htmlFor="evento-titulo" className="section-label mb-1.5 block">Título *</label>
                        <input
                            id="evento-titulo"
                            type="text"
                            required
                            placeholder={
                                formAlcance === 'instituto'
                                    ? 'Ej: Plazo institucional de cierre documental'
                                    : formAlcance === 'coordinacion'
                                        ? 'Ej: Entrega consolidada de Planes Analíticos por carrera'
                                        : 'Ej: Entrega de documentos docentes de carrera'
                            }
                            value={formTitulo}
                            onChange={(e) => setFormTitulo(e.target.value)}
                            className="input-vercel text-sm"
                        />
                    </div>

                    {/* Descripción */}
                    <div className="space-y-1">
                        <label htmlFor="evento-descripcion" className="section-label mb-1.5 block">Descripción o indicaciones</label>
                        <textarea
                            id="evento-descripcion"
                            rows={3}
                            placeholder="Indicaciones operativas, criterios de entrega o detalles del evento..."
                            value={formDescripcion}
                            onChange={(e) => setFormDescripcion(e.target.value)}
                            className="input-vercel text-sm resize-none"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label htmlFor="evento-fecha-inicio" className="section-label mb-1.5 block">Fecha de inicio *</label>
                            <input
                                id="evento-fecha-inicio"
                                type="date"
                                required
                                max={fechaTecho}
                                value={formFechaInicio || ''}
                                onChange={(e) => setFormFechaInicio(e.target.value)}
                                className="input-vercel text-sm"
                            />
                        </div>

                        <div className="space-y-1">
                            <label htmlFor="evento-fecha-fin" className="section-label mb-1.5 block">Fecha límite / fin</label>
                            <input
                                id="evento-fecha-fin"
                                type="date"
                                min={formFechaInicio || undefined}
                                max={fechaTecho}
                                disabled={!formFechaInicio}
                                value={formFechaFin || ''}
                                onChange={(e) => setFormFechaFin(e.target.value)}
                                className="input-vercel text-sm disabled:opacity-50"
                            />
                        </div>
                    </div>

                    {/* Opciones adicionales colapsables */}
                    <div className="border-t border-slate-200 dark:border-zinc-800 pt-3">
                        <button
                            type="button"
                            onClick={() => setShowOpciones((prev) => !prev)}
                            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                        >
                            <ChevronDown size={14} className={`transition-transform ${showOpciones ? 'rotate-180' : ''}`} />
                            <span>Opciones adicionales (categoría, color, recordatorio)</span>
                        </button>

                        {showOpciones && (
                            <div className="grid grid-cols-2 gap-4 mt-4">
                                <div className="space-y-1">
                                    <label htmlFor="evento-tipo" className="section-label mb-1.5 block">Categoría / Tipo</label>
                                    <select
                                        id="evento-tipo"
                                        value={formTipo}
                                        onChange={(e) => setFormTipo(e.target.value)}
                                        className="input-vercel text-sm"
                                    >
                                        <option value="Hito">Fecha límite / Entrega</option>
                                        {canCreateCoordinacion && <option value="Coordinacion">Gestión de coordinación</option>}
                                        <option value="Tarea">Tarea académica</option>
                                        <option value="Reunion">Reunión de área / carrera</option>
                                        {canPublishInstituto && <option value="Normativo">Normativo / Institucional</option>}
                                    </select>
                                </div>

                                <div className="space-y-1">
                                    <label htmlFor="evento-color" className="section-label mb-1.5 block">Etiqueta visual (color)</label>
                                    <select
                                        id="evento-color"
                                        value={formColorHex}
                                        onChange={(e) => setFormColorHex(e.target.value)}
                                        className="input-vercel text-sm"
                                    >
                                        {COLORES_OPCIONES.map(({ value, label }) => (
                                            <option key={value} value={value}>{label}</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-1">
                                    <label htmlFor="evento-prioridad" className="section-label mb-1.5 block">Prioridad</label>
                                    <select
                                        id="evento-prioridad"
                                        value={formPrioridad}
                                        onChange={(e) => setFormPrioridad(e.target.value)}
                                        className="input-vercel text-sm"
                                    >
                                        <option value="Baja">Baja</option>
                                        <option value="Media">Media</option>
                                        <option value="Alta">Alta</option>
                                    </select>
                                </div>

                                <div className="space-y-1">
                                    <label htmlFor="evento-estado" className="section-label mb-1.5 block">Estado</label>
                                    <select
                                        id="evento-estado"
                                        value={formEstado}
                                        onChange={(e) => setFormEstado(e.target.value)}
                                        className="input-vercel text-sm"
                                    >
                                        <option value="Pendiente">Pendiente</option>
                                        <option value="EnProgreso">En Progreso</option>
                                        <option value="Completado">Completado</option>
                                        <option value="Cancelado">Cancelado</option>
                                    </select>
                                </div>

                                <div className="space-y-1">
                                    <label htmlFor="evento-alerta-dias" className="section-label mb-1.5 block">Recordatorio (días antes)</label>
                                    <input
                                        id="evento-alerta-dias"
                                        type="number"
                                        min={0}
                                        max={90}
                                        placeholder="Ej: 3 (vacío = sin alerta)"
                                        value={formAlertaDias}
                                        onChange={(e) => setFormAlertaDias(e.target.value === '' ? '' : Number(e.target.value))}
                                        className="input-vercel text-sm"
                                    />
                                </div>

                                {!isDesglose && (
                                    <div className="space-y-1 flex flex-col justify-end">
                                        <span className="section-label mb-1.5 block">Repetición</span>
                                        <div className="flex items-center gap-3 px-4 py-2.5 bg-zinc-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg">
                                            <input
                                                type="checkbox"
                                                id="recurrencia_anual"
                                                checked={formRecurrenciaAnual}
                                                onChange={(e) => setFormRecurrenciaAnual(e.target.checked)}
                                                className="w-4 h-4 accent-[#0070f3] cursor-pointer"
                                            />
                                            <label htmlFor="recurrencia_anual" className="text-sm text-slate-800 dark:text-zinc-200 cursor-pointer select-none">
                                                Se repite cada año
                                            </label>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <div className="p-6 border-t border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 shrink-0 flex gap-4">
                    <button
                        type="button"
                        onClick={onClose}
                        className="btn-vercel-secondary flex-1 py-2.5 text-xs font-semibold cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        className="bg-[#0070f3] hover:bg-[#005bb5] text-white rounded-lg shadow-sm flex-1 py-2.5 text-xs font-semibold cursor-pointer transition-colors"
                    >
                        {isDesglose ? 'Asignar fecha' : isEditing ? 'Actualizar evento' : 'Guardar evento'}
                    </button>
                </div>
            </form>
        </div>,
        document.body
    );
};
