import React, { useState, useEffect } from 'react';
import {
    carreraCurricularService,
    type GobernanzaCarreraResumenDto
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';

interface ProyectoCesTabProps {
    resumen: GobernanzaCarreraResumenDto;
    onRefresh: () => Promise<void>;
}

export const ProyectoCesTab: React.FC<ProyectoCesTabProps> = ({ resumen, onRefresh }) => {
    const { addToast } = useNotifications();

    const [editing, setEditing] = useState(false);
    const [codigoCases, setCodigoCases] = useState('');
    const [aliasCarrera, setAliasCarrera] = useState('');
    const [numeroCreditos, setNumeroCreditos] = useState('');
    const [directorCarrera, setDirectorCarrera] = useState('');
    const [modalidadesIds, setModalidadesIds] = useState<number[]>([]);
    const [savingSigafi, setSavingSigafi] = useState(false);

    const syncFromResumen = () => {
        const s = resumen.datos_sigafi;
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
        const creditosNum = numeroCreditos.trim() ? Number(numeroCreditos.trim()) : null;
        if (creditosNum !== null && (!Number.isInteger(creditosNum) || creditosNum < 0 || creditosNum > 500)) {
            addToast('Dato inválido', 'El número de créditos debe ser un entero entre 0 y 500.', 'warning');
            return;
        }

        setSavingSigafi(true);
        try {
            await carreraCurricularService.actualizarDatosSigafi({
                id_carrera: resumen.id_carrera,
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
            await onRefresh();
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

    return (
        <form
            onSubmit={handleGuardarSigafi}
            className="bento-card static p-6 space-y-5"
        >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-zinc-800 pb-4">
                <h2 className="text-base font-semibold text-text-main">
                    Datos de la carrera
                </h2>
                <div className="flex items-center gap-2 shrink-0">
                    {editing ? (
                        <>
                            <button
                                type="button"
                                onClick={handleCancelar}
                                disabled={savingSigafi}
                                className="btn-vercel-secondary"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={savingSigafi}
                                className="btn-brand disabled:opacity-40"
                            >
                                {savingSigafi ? 'Guardando...' : 'Guardar'}
                            </button>
                        </>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setEditing(true)}
                            className="btn-vercel-secondary"
                        >
                            Editar
                        </button>
                    )}
                </div>
            </div>

            {editing ? (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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
                        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                            <label className="block text-xs font-medium text-text-main">
                                Modalidades habilitadas para la carrera
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                                {catalogoModalidades.map(mod => {
                                    const selected = modalidadesIds.includes(mod.id_modalidad);
                                    return (
                                        <button
                                            key={mod.id_modalidad}
                                            type="button"
                                            onClick={() => toggleModalidad(mod.id_modalidad)}
                                            className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                                                selected
                                                    ? 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:border-slate-400 font-medium'
                                            }`}
                                        >
                                            {mod.nombre}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </>
            ) : (
                <dl className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                    <div className="py-3 first:pt-0 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 sm:w-56 shrink-0">
                            Código CACES / CES
                        </dt>
                        <dd className="font-mono font-semibold text-text-main">
                            {resumen.datos_sigafi?.codigo_cases || 'No registrado'}
                        </dd>
                    </div>
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 sm:w-56 shrink-0">
                            Sigla / Alias
                        </dt>
                        <dd className="font-mono font-semibold text-text-main">
                            {resumen.datos_sigafi?.alias_carrera || 'No registrado'}
                        </dd>
                    </div>
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 sm:w-56 shrink-0">
                            Total créditos
                        </dt>
                        <dd className="font-mono font-semibold text-text-main">
                            {resumen.datos_sigafi?.numero_creditos != null
                                ? `${resumen.datos_sigafi.numero_creditos} créditos`
                                : 'No registrado'}
                        </dd>
                    </div>
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                        <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 sm:w-56 shrink-0">
                            Director / Coordinador
                        </dt>
                        <dd className="font-medium text-text-main">
                            {resumen.datos_sigafi?.director_carrera || 'No registrado'}
                        </dd>
                    </div>
                    {catalogoModalidades.length > 0 && (
                        <div className="py-3 last:pb-0 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                            <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 sm:w-56 shrink-0">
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
    );
};
