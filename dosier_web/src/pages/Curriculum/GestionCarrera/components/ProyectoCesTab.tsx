import React, { useState, useEffect } from 'react';
import {
    carreraCurricularService,
    type GobernanzaCarreraResumenDto
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';
import { DesignarCoordinadorModal } from './DesignarCoordinadorModal';

interface ProyectoCesTabProps {
    resumen: GobernanzaCarreraResumenDto;
    onRefresh: () => Promise<void>;
    canManageStructure?: boolean;
    onEstadoCarreraChanged?: () => Promise<void>;
}

export const ProyectoCesTab: React.FC<ProyectoCesTabProps> = ({
    resumen,
    onRefresh,
    canManageStructure = false,
    onEstadoCarreraChanged
}) => {
    const { addToast } = useNotifications();

    const [editing, setEditing] = useState(false);
    const [nombreCarrera, setNombreCarrera] = useState('');
    const [codigoCases, setCodigoCases] = useState('');
    const [aliasCarrera, setAliasCarrera] = useState('');
    const [numeroCreditos, setNumeroCreditos] = useState('');
    const [directorCarrera, setDirectorCarrera] = useState('');
    const [modalidadesIds, setModalidadesIds] = useState<number[]>([]);
    const [savingSigafi, setSavingSigafi] = useState(false);
    const [confirmEstadoOpen, setConfirmEstadoOpen] = useState(false);
    const [togglingEstado, setTogglingEstado] = useState(false);
    const [isDesignarCoordOpen, setIsDesignarCoordOpen] = useState(false);

    const syncFromResumen = () => {
        const s = resumen.datos_sigafi;
        setNombreCarrera(s?.nombre_carrera ?? resumen.nombre_carrera ?? '');
        setCodigoCases(s?.codigo_cases ?? '');
        setAliasCarrera(s?.alias_carrera ?? '');
        setNumeroCreditos(s?.numero_creditos != null ? String(s.numero_creditos) : '');
        setDirectorCarrera(s?.director_carrera ?? '');
        setModalidadesIds(
            (s?.modalidades_catalogo ?? [])
                .filter(m => m.activa)
                .map(m => m.id_modalidad)
        );
    };

    useEffect(() => {
        syncFromResumen();
        setEditing(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resumen.id_carrera, resumen.datos_sigafi]);

    const toggleModalidad = (idModalidad: number) => {
        setModalidadesIds(prev =>
            prev.includes(idModalidad)
                ? prev.filter(id => id !== idModalidad)
                : [...prev, idModalidad]
        );
    };

    const handleCancelar = () => {
        syncFromResumen();
        setEditing(false);
    };

    const handleGuardarSigafi = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editing) return;
        const nombreTrim = nombreCarrera.trim();
        if (canManageStructure && !nombreTrim) {
            addToast('Dato requerido', 'El nombre oficial de la carrera no puede quedar vacío.', 'warning');
            return;
        }
        const creditosNum = numeroCreditos.trim() ? Number(numeroCreditos.trim()) : null;
        if (creditosNum !== null && (!Number.isInteger(creditosNum) || creditosNum < 0 || creditosNum > 500)) {
            addToast('Dato inválido', 'El número de créditos debe ser un entero entre 0 y 500.', 'warning');
            return;
        }

        if (catalogoModalidades.length > 0 && modalidadesIds.length === 0) {
            addToast('Modalidad requerida', 'Debe mantener al menos una modalidad habilitada para la carrera.', 'warning');
            return;
        }

        setSavingSigafi(true);
        try {
            await carreraCurricularService.actualizarDatosSigafi({
                id_carrera: resumen.id_carrera,
                nombre_carrera: canManageStructure ? nombreTrim : undefined,
                codigo_cases: codigoCases.trim() ? codigoCases.trim().toUpperCase() : null,
                alias_carrera: aliasCarrera.trim() ? aliasCarrera.trim().toUpperCase() : null,
                numero_creditos: creditosNum,
                director_carrera: directorCarrera.trim() || null,
                modalidades_ids: modalidadesIds
            });
            addToast(
                'Datos actualizados',
                'Los datos de la carrera y sus modalidades se actualizaron correctamente.',
                'success'
            );
            setEditing(false);
            if (onEstadoCarreraChanged) {
                await onEstadoCarreraChanged();
            } else {
                await onRefresh();
            }
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudieron actualizar los datos de la carrera.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSavingSigafi(false);
        }
    };

    const catalogoModalidades = resumen.datos_sigafi?.modalidades_catalogo ?? [];
    const modalidadesActivas = catalogoModalidades.filter(m => m.activa);
    const isActiva = resumen.datos_sigafi?.activa ?? true;

    const handleConfirmarCambioEstado = async () => {
        setTogglingEstado(true);
        try {
            const nuevoEstado = !isActiva;
            await carreraCurricularService.cambiarEstadoCarreraSigafi(resumen.id_carrera, nuevoEstado);
            addToast(
                nuevoEstado ? 'Carrera reactivada' : 'Carrera inactivada',
                `${resumen.nombre_carrera} ahora se encuentra ${nuevoEstado ? 'activa' : 'inactiva'} en SIGAFI.`,
                'success'
            );
            setConfirmEstadoOpen(false);
            if (onEstadoCarreraChanged) {
                await onEstadoCarreraChanged();
            } else {
                await onRefresh();
            }
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudo actualizar el estado de la carrera.';
            addToast('Error al cambiar estado', msg, 'error');
        } finally {
            setTogglingEstado(false);
        }
    };

    return (
        <>
        <form
            onSubmit={handleGuardarSigafi}
            className="bento-card static p-6 space-y-6"
        >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <h2 className="text-base font-semibold text-text-main">
                        Datos de la carrera
                    </h2>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-dim">
                        <span
                            className={`w-1.5 h-1.5 rounded-full ${
                                isActiva ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-zinc-500'
                            }`}
                        />
                        <span>{isActiva ? 'Activa' : 'Inactiva'}</span>
                    </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {editing ? (
                        <>
                            <button
                                key="btn-cancelar-sigafi"
                                type="button"
                                onClick={handleCancelar}
                                disabled={savingSigafi}
                                className="btn-vercel-secondary"
                            >
                                Cancelar
                            </button>
                            <button
                                key="btn-guardar-sigafi"
                                type="submit"
                                disabled={savingSigafi}
                                className="btn-brand disabled:opacity-40"
                            >
                                {savingSigafi ? 'Guardando...' : 'Guardar'}
                            </button>
                        </>
                    ) : (
                        <>
                            {canManageStructure && (
                                <>
                                    <button
                                        key="btn-coord-sigafi"
                                        type="button"
                                        onClick={() => setIsDesignarCoordOpen(true)}
                                        className="btn-vercel-secondary"
                                    >
                                        {resumen.coordinador_actual ? 'Cambiar coordinador' : 'Designar coordinador'}
                                    </button>
                                    <button
                                        key="btn-estado-sigafi"
                                        type="button"
                                        onClick={() => setConfirmEstadoOpen(true)}
                                        className="btn-vercel-secondary"
                                    >
                                        {isActiva ? 'Inactivar carrera' : 'Reactivar carrera'}
                                    </button>
                                </>
                            )}
                            <button
                                key="btn-editar-sigafi"
                                type="button"
                                onClick={e => {
                                    e.preventDefault();
                                    setEditing(true);
                                }}
                                className="btn-vercel-secondary"
                            >
                                Editar
                            </button>
                        </>
                    )}
                </div>
            </div>

            {editing ? (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        {canManageStructure && (
                            <div className="space-y-1.5 md:col-span-2 lg:col-span-4">
                                <label className="block text-xs font-medium text-text-main">
                                    Nombre oficial de la carrera *
                                </label>
                                <input
                                    type="text"
                                    required
                                    maxLength={100}
                                    value={nombreCarrera}
                                    onChange={e => setNombreCarrera(e.target.value)}
                                    placeholder="Nombre oficial registrado en SIGAFI"
                                    className="input-vercel !text-xs sm:!text-sm"
                                />
                            </div>
                        )}

                        <div className="space-y-1.5 lg:col-span-2">
                            <label className="block text-xs font-medium text-text-main">
                                Código de carrera (CACES / CES)
                            </label>
                            <input
                                type="text"
                                maxLength={20}
                                value={codigoCases}
                                onChange={e => setCodigoCases(e.target.value)}
                                placeholder="Ej: 550613A-P-01"
                                className="input-vercel !text-xs font-mono"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Sigla / Alias
                            </label>
                            <input
                                type="text"
                                maxLength={5}
                                value={aliasCarrera}
                                onChange={e => setAliasCarrera(e.target.value)}
                                placeholder="Ej: SOF"
                                className="input-vercel !text-xs font-mono"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Total créditos
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={500}
                                value={numeroCreditos}
                                onChange={e => setNumeroCreditos(e.target.value)}
                                placeholder="Ej: 60"
                                className="input-vercel !text-xs font-mono"
                            />
                        </div>

                        <div className="space-y-1.5 md:col-span-2 lg:col-span-4">
                            <label className="block text-xs font-medium text-text-main">
                                Director / Coordinador registrado
                            </label>
                            <input
                                type="text"
                                maxLength={100}
                                value={directorCarrera}
                                onChange={e => setDirectorCarrera(e.target.value)}
                                placeholder="Nombre completo del responsable de carrera"
                                className="input-vercel !text-xs sm:!text-sm"
                            />
                        </div>
                    </div>

                    {catalogoModalidades.length > 0 && (
                        <div className="space-y-2.5 pt-1">
                            <label className="block text-xs font-medium text-text-main">
                                Modalidades habilitadas para la carrera
                            </label>
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
                                {catalogoModalidades.map(mod => {
                                    const selected = modalidadesIds.includes(mod.id_modalidad);
                                    return (
                                        <label
                                            key={mod.id_modalidad}
                                            className="inline-flex items-center gap-2 text-xs text-text-main cursor-pointer select-none"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={selected}
                                                onChange={() => toggleModalidad(mod.id_modalidad)}
                                                className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer"
                                            />
                                            <span className={selected ? 'font-medium' : 'text-text-muted'}>
                                                {mod.nombre}
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </>
            ) : (
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 text-xs">
                    <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Nombre oficial
                        </dt>
                        <dd className="font-semibold text-sm text-text-main">
                            {resumen.nombre_carrera}
                        </dd>
                    </div>
                    <div className="space-y-1">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Código CACES / CES
                        </dt>
                        <dd className="font-mono font-semibold text-text-main">
                            {resumen.datos_sigafi?.codigo_cases || 'No registrado'}
                        </dd>
                    </div>
                    <div className="space-y-1">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Sigla / Alias
                        </dt>
                        <dd className="font-mono font-semibold text-text-main">
                            {resumen.datos_sigafi?.alias_carrera || 'No registrado'}
                        </dd>
                    </div>
                    <div className="space-y-1">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Total créditos
                        </dt>
                        <dd className="font-mono font-semibold text-text-main">
                            {resumen.datos_sigafi?.numero_creditos != null
                                ? `${resumen.datos_sigafi.numero_creditos} créditos`
                                : 'No registrado'}
                        </dd>
                    </div>
                    <div className="space-y-1">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Coordinador de carrera (autoridad oficial)
                        </dt>
                        <dd className="space-y-0.5">
                            <div className="font-medium text-text-main">
                                {resumen.coordinador_actual?.nombre_completo ||
                                    resumen.datos_sigafi?.director_carrera ||
                                    'Sin designación activa'}
                            </div>
                            {resumen.coordinador_actual && (
                                <div className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                                    CI {resumen.coordinador_actual.id_sigafi} · Designado el{' '}
                                    {resumen.coordinador_actual.fecha_designacion}
                                </div>
                            )}
                        </dd>
                    </div>
                    {catalogoModalidades.length > 0 && (
                        <div className="space-y-1 sm:col-span-2">
                            <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Modalidades habilitadas
                            </dt>
                            <dd className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                {modalidadesActivas.length > 0 ? (
                                    modalidadesActivas.map(mod => (
                                        <span
                                            key={mod.id_modalidad}
                                            className="inline-flex items-center gap-1.5 text-xs font-medium text-text-main"
                                        >
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                            <span>{mod.nombre}</span>
                                        </span>
                                    ))
                                ) : (
                                    <span className="text-text-dim">Sin modalidades habilitadas</span>
                                )}
                            </dd>
                        </div>
                    )}
                </dl>
            )}
        </form>

        {canManageStructure && (
            <DesignarCoordinadorModal
                isOpen={isDesignarCoordOpen}
                idCarrera={resumen.id_carrera}
                nombreCarrera={resumen.nombre_carrera}
                coordinadorActualSigafi={resumen.coordinador_actual?.id_sigafi ?? null}
                onClose={() => setIsDesignarCoordOpen(false)}
                onDesignated={async () => {
                    if (onEstadoCarreraChanged) {
                        await onEstadoCarreraChanged();
                    } else {
                        await onRefresh();
                    }
                }}
            />
        )}

        {confirmEstadoOpen && (
            <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-estado-carrera-title"
            >
                <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                    <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                        <h3
                            id="confirm-estado-carrera-title"
                            className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                        >
                            {isActiva ? 'Inactivar carrera institucional' : 'Reactivar carrera institucional'}
                        </h3>
                    </div>
                    <div className="px-6 py-5 space-y-2 text-xs text-slate-600 dark:text-zinc-300">
                        <p>
                            {isActiva
                                ? `Se marcará la carrera ${resumen.nombre_carrera} como inactiva en SIGAFI. No se eliminará ningún registro histórico ni PEA existente.`
                                : `Se reactivará la carrera ${resumen.nombre_carrera} en SIGAFI para que vuelva a figurar en el catálogo institucional vigente.`}
                        </p>
                    </div>
                    <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setConfirmEstadoOpen(false)}
                            disabled={togglingEstado}
                            className="btn-vercel-secondary"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={handleConfirmarCambioEstado}
                            disabled={togglingEstado}
                            className="btn-brand disabled:opacity-40"
                        >
                            {togglingEstado
                                ? 'Actualizando...'
                                : isActiva
                                ? 'Confirmar inactivación'
                                : 'Confirmar reactivación'}
                        </button>
                    </div>
                </div>
            </div>
        )}
        </>
    );
};
