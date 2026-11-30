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

    const [codigoCases, setCodigoCases] = useState('');
    const [aliasCarrera, setAliasCarrera] = useState('');
    const [numeroCreditos, setNumeroCreditos] = useState('');
    const [directorCarrera, setDirectorCarrera] = useState('');
    const [modalidadesIds, setModalidadesIds] = useState<number[]>([]);
    const [savingSigafi, setSavingSigafi] = useState(false);

    useEffect(() => {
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
    }, [resumen.id_carrera, resumen.datos_sigafi]);

    const toggleModalidad = (idModalidad: number) => {
        setModalidadesIds(prev =>
            prev.includes(idModalidad)
                ? prev.filter(id => id !== idModalidad)
                : [...prev, idModalidad]
        );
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
                'Los datos de la carrera y sus modalidades se actualizaron directamente en SIGAFI.',
                'success'
            );
            await onRefresh();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudieron actualizar los datos de la carrera en SIGAFI.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSavingSigafi(false);
        }
    };

    const catalogoModalidades = resumen.datos_sigafi?.modalidades_catalogo ?? [];

    return (
        <form
            onSubmit={handleGuardarSigafi}
            className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-5"
        >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-zinc-800 pb-4">
                <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Datos de la carrera (SIGAFI)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Los cambios se guardan directamente en SIGAFI y se reflejan de inmediato en los PEAs de la carrera.
                    </p>
                </div>
                <button
                    type="submit"
                    disabled={savingSigafi}
                    className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                >
                    {savingSigafi ? 'Guardando...' : 'Guardar datos de carrera'}
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5 lg:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Código de carrera (CACES / CES)
                    </label>
                    <input
                        type="text"
                        maxLength={20}
                        value={codigoCases}
                        onChange={e => setCodigoCases(e.target.value)}
                        placeholder="Ej: 550613A-P-01"
                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15"
                    />
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Sigla / Alias
                    </label>
                    <input
                        type="text"
                        maxLength={5}
                        value={aliasCarrera}
                        onChange={e => setAliasCarrera(e.target.value)}
                        placeholder="Ej: SOF"
                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                    />
                </div>

                <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Total créditos
                    </label>
                    <input
                        type="number"
                        min={0}
                        max={500}
                        value={numeroCreditos}
                        onChange={e => setNumeroCreditos(e.target.value)}
                        placeholder="Ej: 60"
                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                    />
                </div>

                <div className="space-y-1.5 md:col-span-2 lg:col-span-4">
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Director / Coordinador registrado
                    </label>
                    <input
                        type="text"
                        maxLength={100}
                        value={directorCarrera}
                        onChange={e => setDirectorCarrera(e.target.value)}
                        placeholder="Nombre completo del responsable de carrera"
                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15"
                    />
                </div>
            </div>

            {catalogoModalidades.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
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
        </form>
    );
};
