import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
    carreraCurricularService,
    type AsignaturaMallaCurricularDto,
    type GobernanzaCarreraResumenDto,
    type NivelAporteTributacion
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';
import { EditarMateriaSigafiModal } from './EditarMateriaSigafiModal';

interface MateriasYRdasTabProps {
    resumen: GobernanzaCarreraResumenDto;
    onRefresh: () => Promise<void>;
    onGoToRdas: () => void;
}

const NIVELES: Array<{ value: NivelAporteTributacion | null; label: string }> = [
    { value: null, label: 'No aplica' },
    { value: 'Introductorio', label: 'Introductorio' },
    { value: 'Medio', label: 'Medio' },
    { value: 'Avanzado', label: 'Avanzado' }
];

export const MateriasYRdasTab: React.FC<MateriasYRdasTabProps> = ({
    resumen,
    onRefresh,
    onGoToRdas
}) => {
    const { addToast } = useNotifications();
    const [search, setSearch] = useState('');
    const [semestreFiltro, setSemestreFiltro] = useState<string>('todos');
    const [materiaActiva, setMateriaActiva] = useState<AsignaturaMallaCurricularDto | null>(null);
    const [materiaEditandoSigafi, setMateriaEditandoSigafi] = useState<AsignaturaMallaCurricularDto | null>(null);
    const [seleccion, setSeleccion] = useState<Record<number, NivelAporteTributacion | null>>({});
    const [saving, setSaving] = useState(false);

    const rdas = resumen.perfil_egreso?.resultados ?? [];

    const semestresDisponibles = useMemo(() => {
        const list: string[] = [];
        resumen.asignaturas.forEach(a => {
            if (!list.includes(a.semestre)) list.push(a.semestre);
        });
        return list;
    }, [resumen.asignaturas]);

    const tributacionPorMateria = useMemo(() => {
        const map = new Map<
            number,
            Array<{ id_resultado_perfil: number; codigo: string; nivel: NivelAporteTributacion }>
        >();
        resumen.tributaciones.forEach(t => {
            const list = map.get(t.id_asignatura) ?? [];
            list.push({
                id_resultado_perfil: t.id_resultado_perfil,
                codigo: t.codigo_rda_perfil,
                nivel: t.nivel_aporte
            });
            map.set(t.id_asignatura, list);
        });
        return map;
    }, [resumen.tributaciones]);

    const materiasFiltradas = useMemo(() => {
        const q = search.trim().toLowerCase();
        return resumen.asignaturas.filter(a => {
            const matchSemestre = semestreFiltro === 'todos' || a.semestre === semestreFiltro;
            const matchSearch =
                !q ||
                a.nombre_asignatura.toLowerCase().includes(q) ||
                (a.codigo || '').toLowerCase().includes(q) ||
                a.semestre.toLowerCase().includes(q);
            return matchSemestre && matchSearch;
        });
    }, [resumen.asignaturas, semestreFiltro, search]);

    const abrirEditorMateria = (materia: AsignaturaMallaCurricularDto) => {
        const existentes = tributacionPorMateria.get(materia.id_asignatura) ?? [];
        const inicial: Record<number, NivelAporteTributacion | null> = {};
        rdas.forEach(r => {
            const found = existentes.find(e => e.id_resultado_perfil === r.id_resultado_perfil);
            inicial[r.id_resultado_perfil] = found ? found.nivel : null;
        });
        setSeleccion(inicial);
        setMateriaActiva(materia);
    };

    const handleGuardarMateria = async () => {
        if (!materiaActiva) return;
        setSaving(true);
        try {
            const items = Object.entries(seleccion)
                .filter(([, nivel]) => nivel !== null)
                .map(([idStr, nivel]) => ({
                    id_resultado_perfil: Number(idStr),
                    nivel_aporte: nivel as NivelAporteTributacion
                }));

            await carreraCurricularService.guardarTributacionAsignatura({
                id_carrera: resumen.id_carrera,
                id_malla: resumen.id_malla,
                id_asignatura: materiaActiva.id_asignatura,
                items
            });

            addToast(
                'Cambios guardados',
                `Se actualizaron los RDAs de ${materiaActiva.nombre_asignatura}.`,
                'success'
            );
            setMateriaActiva(null);
            await onRefresh();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudieron guardar los RDAs de la materia.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSaving(false);
        }
    };

    const totalHoras = useMemo(
        () => resumen.asignaturas.reduce((acc, a) => acc + (a.horas || 0), 0),
        [resumen.asignaturas]
    );
    const totalCreditos = useMemo(
        () => resumen.asignaturas.reduce((acc, a) => acc + (a.creditos || 0), 0),
        [resumen.asignaturas]
    );

    return (
        <div className="space-y-5">
            {rdas.length === 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                        Aún no hay resultados de aprendizaje (RDAs) registrados para esta carrera. Agrégalos primero para poder asignarlos a cada materia.
                    </p>
                    <button
                        type="button"
                        onClick={onGoToRdas}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] shrink-0 cursor-pointer"
                    >
                        Ir a Resultados de la carrera
                    </button>
                </div>
            )}

            {/* Filtros por Semestre + Buscador */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400 dark:text-zinc-500 text-[11px] font-mono uppercase tracking-wider mr-1">
                        Semestre:
                    </span>
                    <button
                        type="button"
                        onClick={() => setSemestreFiltro('todos')}
                        className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                            semestreFiltro === 'todos'
                                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 font-medium'
                        }`}
                    >
                        Todos ({resumen.asignaturas.length})
                    </button>
                    {semestresDisponibles.map(sem => (
                        <button
                            key={sem}
                            type="button"
                            onClick={() => setSemestreFiltro(sem)}
                            className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                                semestreFiltro === sem
                                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 font-medium'
                            }`}
                        >
                            {sem}
                        </button>
                    ))}
                </div>

                <div className="relative w-full lg:w-64">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Buscar materia..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                    />
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                <span>
                    Elige una materia para marcar a qué resultados de la carrera aporta. Los docentes verán esta selección en la Sección D del PEA.
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                    Malla SIGAFI · {totalHoras} h · {totalCreditos} créditos
                </span>
            </div>

            {/* Tabla Unificada: Malla + RDAs asignados */}
            <div className="overflow-x-auto border border-slate-200/90 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                            <th className="py-3 pl-5 pr-3">Semestre</th>
                            <th className="py-3 px-3">Materia</th>
                            <th className="py-3 px-3">Unidad</th>
                            <th className="py-3 px-3 text-right">Horas / Créd.</th>
                            <th className="py-3 px-3">RDAs asignados</th>
                            <th className="py-3 pl-3 pr-5 text-right w-36">Acción</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                        {materiasFiltradas.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-zinc-400">
                                    No se encontraron materias para este filtro.
                                </td>
                            </tr>
                        ) : (
                            materiasFiltradas.map(m => {
                                const asignados = tributacionPorMateria.get(m.id_asignatura) ?? [];
                                return (
                                    <tr
                                        key={m.id_detalle_malla}
                                        className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/50 transition-colors"
                                    >
                                        <td className="py-3.5 pl-5 pr-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap font-medium">
                                            {m.semestre}
                                        </td>
                                        <td className="py-3.5 px-3">
                                            <div className="font-semibold text-slate-900 dark:text-zinc-100">
                                                {m.nombre_asignatura}
                                            </div>
                                            {m.codigo && (
                                                <div className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
                                                    {m.codigo}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3.5 px-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                                            {m.unidad_organizacion || '—'}
                                        </td>
                                        <td className="py-3.5 px-3 text-right font-mono text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                                            {m.horas} h · {m.creditos} cr
                                        </td>
                                        <td className="py-3.5 px-3">
                                            {asignados.length > 0 ? (
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                                    {asignados.map(a => (
                                                        <span
                                                            key={a.id_resultado_perfil}
                                                            className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-zinc-300"
                                                        >
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                            <span className="font-mono font-medium">{a.codigo}</span>
                                                            <span className="text-slate-400">({a.nivel})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                    <span>Sin asignar</span>
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setMateriaEditandoSigafi(m)}
                                                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-slate-400 transition-colors cursor-pointer"
                                                >
                                                    Editar malla
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={rdas.length === 0}
                                                    onClick={() => abrirEditorMateria(m)}
                                                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-[#0070f3] hover:text-[#0070f3] transition-colors disabled:opacity-40 cursor-pointer"
                                                >
                                                    {asignados.length > 0 ? 'Editar RDAs' : 'Asignar RDAs'}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Modal Sólido Centrado: Editar datos de materia en SIGAFI */}
            {materiaEditandoSigafi && (
                <EditarMateriaSigafiModal
                    idCarrera={resumen.id_carrera}
                    idMalla={resumen.id_malla}
                    materia={materiaEditandoSigafi}
                    todasLasMaterias={resumen.asignaturas}
                    tiposAsignatura={resumen.tipos_asignatura_catalogo ?? []}
                    onClose={() => setMateriaEditandoSigafi(null)}
                    onSaved={onRefresh}
                />
            )}

            {/* Modal Sólido Centrado: Asignar RDAs con texto completo visible */}
            {materiaActiva && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                    <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden">
                        <div className="flex items-start justify-between gap-4 px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                            <div>
                                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {materiaActiva.nombre_asignatura}
                                </h3>
                                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                    {materiaActiva.semestre}
                                    {materiaActiva.codigo ? ` · ${materiaActiva.codigo}` : ''} · Elige a qué resultados de la carrera aporta esta materia.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setMateriaActiva(null)}
                                aria-label="Cerrar"
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800 bg-white dark:bg-zinc-950">
                            {rdas.map(r => {
                                const nivelActual = seleccion[r.id_resultado_perfil] ?? null;
                                return (
                                    <div key={r.id_resultado_perfil} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                                        <div className="space-y-1">
                                            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                                {r.codigo}
                                            </div>
                                            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                                                {r.descripcion}
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            {NIVELES.map(opt => {
                                                const active = nivelActual === opt.value;
                                                return (
                                                    <button
                                                        key={opt.label}
                                                        type="button"
                                                        onClick={() =>
                                                            setSeleccion(prev => ({
                                                                ...prev,
                                                                [r.id_resultado_perfil]: opt.value
                                                            }))
                                                        }
                                                        className={`px-3 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                                                            active
                                                                ? opt.value === null
                                                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100 font-semibold'
                                                                    : 'bg-[#0070f3] text-white border-[#0070f3] font-semibold'
                                                                : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:border-slate-400 font-medium'
                                                        }`}
                                                    >
                                                        {opt.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 shrink-0">
                            <span className="text-xs text-slate-500 dark:text-zinc-400">
                                {Object.values(seleccion).filter(v => v !== null).length} de {rdas.length} RDAs seleccionados
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setMateriaActiva(null)}
                                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={handleGuardarMateria}
                                    className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] disabled:opacity-40 cursor-pointer"
                                >
                                    {saving ? 'Guardando...' : 'Guardar'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
