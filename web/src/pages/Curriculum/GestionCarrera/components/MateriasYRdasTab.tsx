import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
    carreraCurricularService,
    type AsignaturaMallaCurricularDto,
    type GobernanzaCarreraResumenDto
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';
import { EditarMateriaSigafiModal } from './EditarMateriaSigafiModal';
import { AgregarMateriaMallaModal } from './AgregarMateriaMallaModal';

interface MateriasYRdasTabProps {
    resumen: GobernanzaCarreraResumenDto;
    onRefresh: () => Promise<void>;
    canManageStructure?: boolean;
}

const normalizeText = (value: string): string =>
    value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

export const MateriasYRdasTab: React.FC<MateriasYRdasTabProps> = ({
    resumen,
    onRefresh,
    canManageStructure = false
}) => {
    const { addToast } = useNotifications();
    const [search, setSearch] = useState('');
    const [semestreFiltro, setSemestreFiltro] = useState<string>(
        () => resumen.asignaturas[0]?.semestre ?? 'todos'
    );
    const [expandedDetalleId, setExpandedDetalleId] = useState<number | null>(null);
    const [isAgregarOpen, setIsAgregarOpen] = useState(false);
    const [materiaAAnular, setMateriaAAnular] = useState<AsignaturaMallaCurricularDto | null>(null);
    const [anulando, setAnulando] = useState(false);

    const semestresDisponibles = useMemo(() => {
        const list: string[] = [];
        resumen.asignaturas.forEach(a => {
            if (!list.includes(a.semestre)) list.push(a.semestre);
        });
        return list;
    }, [resumen.asignaturas]);

    useEffect(() => {
        setSemestreFiltro(semestresDisponibles[0] ?? 'todos');
        setExpandedDetalleId(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resumen.id_carrera, resumen.id_malla]);

    const materiasFiltradas = useMemo(() => {
        const tokens = normalizeText(search).trim().split(/\s+/).filter(Boolean);
        return resumen.asignaturas.filter(a => {
            const matchSemestre = semestreFiltro === 'todos' || a.semestre === semestreFiltro;
            if (!matchSemestre) return false;
            if (tokens.length === 0) return true;

            const searchable = normalizeText(
                [a.nombre_asignatura, a.codigo || '', a.semestre, a.unidad_organizacion || ''].join(' ')
            );

            return tokens.every(token => searchable.includes(token));
        });
    }, [resumen.asignaturas, semestreFiltro, search]);

    const totalHoras = useMemo(
        () => resumen.asignaturas.reduce((acc, a) => acc + (a.horas || 0), 0),
        [resumen.asignaturas]
    );
    const totalCreditos = useMemo(
        () => resumen.asignaturas.reduce((acc, a) => acc + (a.creditos || 0), 0),
        [resumen.asignaturas]
    );

    const toggleEditar = (idDetalleMalla: number) => {
        setExpandedDetalleId(prev => (prev === idDetalleMalla ? null : idDetalleMalla));
    };

    const handleConfirmarAnular = async () => {
        if (!materiaAAnular) return;
        setAnulando(true);
        try {
            await carreraCurricularService.anularMateriaMallaSigafi(
                resumen.id_carrera,
                resumen.id_malla,
                materiaAAnular.id_detalle_malla
            );
            addToast(
                'Asignatura retirada',
                `${materiaAAnular.nombre_asignatura} fue marcada como anulada en la malla.`,
                'success'
            );
            setMateriaAAnular(null);
            if (expandedDetalleId === materiaAAnular.id_detalle_malla) {
                setExpandedDetalleId(null);
            }
            await onRefresh();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudo retirar la asignatura de la malla.';
            addToast('Error al retirar asignatura', msg, 'error');
        } finally {
            setAnulando(false);
        }
    };

    return (
        <div className="space-y-5">
            {/* Buscador amplio + Filtros por Semestre y resumen de malla */}
            <div className="space-y-3">
                <div className="relative w-full">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Buscar por asignatura, código o unidad curricular..."
                        className="input-vercel !pl-10 !pr-9 !py-2 !text-xs"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            aria-label="Limpiar búsqueda"
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-400 dark:text-zinc-500 text-[11px] font-mono uppercase tracking-wider mr-1">
                            Semestre:
                        </span>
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
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[11px] text-slate-400">
                            {resumen.descripcion_malla} · {totalHoras} h · {totalCreditos} créditos
                        </span>
                        {canManageStructure && resumen.id_malla > 0 && (
                            <button
                                type="button"
                                onClick={() => setIsAgregarOpen(true)}
                                className="btn-brand !px-3 !py-1.5"
                            >
                                Agregar asignatura
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Tabla de Malla Curricular con edición inline */}
            <div className="bento-card static overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                            <th className="py-3 pl-5 pr-3">Semestre</th>
                            <th className="py-3 px-3">Materia</th>
                            <th className="py-3 px-3">Unidad</th>
                            <th className="py-3 px-3 text-right">Horas / Créd.</th>
                            <th className="py-3 pl-3 pr-5 text-right w-28">Acción</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                        {materiasFiltradas.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="py-8 text-center text-text-dim space-y-2">
                                    <div>No se encontraron materias para este filtro.</div>
                                    {search.trim() && semestreFiltro !== 'todos' && (
                                        <button
                                            type="button"
                                            onClick={() => setSemestreFiltro('todos')}
                                            className="btn-vercel-secondary !px-3 !py-1"
                                        >
                                            Buscar en todos los semestres
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ) : (
                            materiasFiltradas.map(m => {
                                const isExpanded = expandedDetalleId === m.id_detalle_malla;
                                return (
                                    <React.Fragment key={m.id_detalle_malla}>
                                        <tr
                                            className={`transition-colors ${
                                                isExpanded
                                                    ? 'bg-blue-50/40 dark:bg-blue-950/20'
                                                    : 'hover:bg-slate-50/70 dark:hover:bg-zinc-900/50'
                                            }`}
                                        >
                                            <td className="py-3.5 pl-5 pr-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap font-medium">
                                                {m.semestre}
                                            </td>
                                            <td className="py-3.5 px-3">
                                                <div className="font-semibold text-text-main">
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
                                            <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleEditar(m.id_detalle_malla)}
                                                        className={`btn-vercel-secondary !px-3 !py-1.5 ${
                                                            isExpanded ? '!border-[#0070f3] !text-[#0070f3] !bg-blue-50/50 dark:!bg-blue-950/30' : ''
                                                        }`}
                                                    >
                                                        Editar
                                                    </button>
                                                    {canManageStructure && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setMateriaAAnular(m)}
                                                            className="btn-vercel-secondary !px-3 !py-1.5 !text-rose-600 dark:!text-rose-400 hover:!border-rose-300 dark:hover:!border-rose-800"
                                                        >
                                                            Retirar
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>

                                        {isExpanded && (
                                            <tr className="bg-slate-50 dark:bg-zinc-900/80 border-b-2 border-slate-200 dark:border-zinc-700">
                                                <td colSpan={5} className="px-6 py-5">
                                                    <EditarMateriaSigafiModal
                                                        idCarrera={resumen.id_carrera}
                                                        idMalla={resumen.id_malla}
                                                        materia={m}
                                                        tiposAsignatura={resumen.tipos_asignatura_catalogo ?? []}
                                                        niveles={resumen.niveles_catalogo ?? []}
                                                        materiasMalla={resumen.asignaturas}
                                                        canManageStructure={canManageStructure}
                                                        onClose={() => setExpandedDetalleId(null)}
                                                        onSaved={onRefresh}
                                                    />
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {canManageStructure && resumen.id_malla > 0 && (
                <AgregarMateriaMallaModal
                    isOpen={isAgregarOpen}
                    idCarrera={resumen.id_carrera}
                    idMalla={resumen.id_malla}
                    nombreCarrera={resumen.nombre_carrera}
                    descripcionMalla={resumen.descripcion_malla}
                    materiasExistentesEnMalla={resumen.asignaturas}
                    onClose={() => setIsAgregarOpen(false)}
                    onAdded={onRefresh}
                />
            )}

            {canManageStructure && materiaAAnular && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="confirm-anular-materia-title"
                >
                    <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                        <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                            <h3
                                id="confirm-anular-materia-title"
                                className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                            >
                                Retirar asignatura de la malla
                            </h3>
                        </div>
                        <div className="px-6 py-5 text-xs text-slate-600 dark:text-zinc-300 space-y-2">
                            <p>
                                Se aplicará baja lógica sobre <strong>{materiaAAnular.nombre_asignatura}</strong> en la malla{' '}
                                <strong>{resumen.descripcion_malla}</strong>. Los registros históricos y PEAs previos se conservarán íntegros.
                            </p>
                        </div>
                        <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setMateriaAAnular(null)}
                                disabled={anulando}
                                className="btn-vercel-secondary"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmarAnular}
                                disabled={anulando}
                                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors disabled:opacity-40 cursor-pointer"
                            >
                                {anulando ? 'Retirando...' : 'Confirmar retiro'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
