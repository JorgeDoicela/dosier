import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
    carreraCurricularService,
    type AutoridadesPeriodoResumenDto,
    type AutoridadPeriodoItemDto,
    type CargoCurricularTipo
} from '../../../../services/carreraCurricularService';
import { usePeriodosAcademicos } from '../../../../hooks/usePeriodosAcademicos';
import { PeriodoSelect } from '../../../../components/Common/PeriodoSelect';
import { useNotifications } from '../../../../api/NotificationsContext';
import { useAuth } from '../../../../api/AuthContext';
import { DesignarCoordinadorModal } from './DesignarCoordinadorModal';
import { ClonarAutoridadesPeriodoModal } from './ClonarAutoridadesPeriodoModal';

interface AutoridadesPeriodoTabProps {
    onAutoridadesChanged?: () => Promise<void> | void;
}

interface ModalTarget {
    cargo: CargoCurricularTipo;
    idCarrera: number | null;
    nombreCarrera: string;
    actualSigafi: string | null;
    actualEsHeredada: boolean;
}

type EstadoFiltro = 'todas' | 'configuradas' | 'respaldo' | 'sin_asignar';

const normalizeText = (value: string): string =>
    value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

const formatFechaDesignacion = (iso?: string | null): string => {
    if (!iso) return '';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!match) return iso;
    return `${match[3]}/${match[2]}/${match[1]}`;
};

export const AutoridadesPeriodoTab: React.FC<AutoridadesPeriodoTabProps> = ({
    onAutoridadesChanged
}) => {
    const { addToast } = useNotifications();
    const { isAdmin, isVicerrector } = useAuth();
    const canManageUpperAuthorities = isAdmin || isVicerrector;
    const {
        periodos,
        periodoActivo,
        loading: loadingPeriodos,
        error: errorPeriodos
    } = usePeriodosAcademicos();

    const [selectedPeriodo, setSelectedPeriodo] = useState<string>('');
    const [resumen, setResumen] = useState<AutoridadesPeriodoResumenDto | null>(null);
    const [loadingResumen, setLoadingResumen] = useState(false);
    const [searchCarrera, setSearchCarrera] = useState('');
    const [estadoFiltro, setEstadoFiltro] = useState<EstadoFiltro>('todas');
    const [ratifyingKey, setRatifyingKey] = useState<string | null>(null);

    const [modalTarget, setModalTarget] = useState<ModalTarget | null>(null);
    const [isClonarOpen, setIsClonarOpen] = useState(false);

    useEffect(() => {
        if (!selectedPeriodo && periodoActivo) {
            setSelectedPeriodo(periodoActivo.id_periodo);
        }
    }, [selectedPeriodo, periodoActivo]);

    useEffect(() => {
        if (errorPeriodos) {
            addToast('Error de carga', 'No se pudieron cargar los períodos académicos.', 'error');
        }
    }, [errorPeriodos, addToast]);

    const fetchResumen = useCallback(async () => {
        if (!selectedPeriodo && loadingPeriodos) return;
        setLoadingResumen(true);
        try {
            const data = await carreraCurricularService.getAutoridadesPorPeriodo(
                selectedPeriodo || undefined
            );
            setResumen(data);
            if (!selectedPeriodo && data.id_periodo) {
                setSelectedPeriodo(data.id_periodo);
            }
        } catch {
            setResumen(null);
            addToast(
                'Error de carga',
                'No se pudieron consultar las autoridades del período seleccionado.',
                'error'
            );
        } finally {
            setLoadingResumen(false);
        }
    }, [selectedPeriodo, loadingPeriodos, addToast]);

    useEffect(() => {
        fetchResumen();
    }, [fetchResumen]);

    const statsCarreras = useMemo(() => {
        const list = resumen?.coordinadores_carrera ?? [];
        let configuradas = 0;
        let respaldo = 0;
        let sinAsignar = 0;
        for (const c of list) {
            if (!c.autoridad) sinAsignar++;
            else if (c.autoridad.es_heredada) respaldo++;
            else configuradas++;
        }
        return { total: list.length, configuradas, respaldo, sinAsignar };
    }, [resumen]);

    const carrerasFiltradas = useMemo(() => {
        if (!resumen) return [];
        const term = normalizeText(searchCarrera.trim());
        return resumen.coordinadores_carrera.filter(c => {
            if (estadoFiltro === 'configuradas' && (!c.autoridad || c.autoridad.es_heredada)) {
                return false;
            }
            if (estadoFiltro === 'respaldo' && (!c.autoridad || !c.autoridad.es_heredada)) {
                return false;
            }
            if (estadoFiltro === 'sin_asignar' && c.autoridad) {
                return false;
            }
            if (!term) return true;
            const haystack = normalizeText(
                [
                    c.nombre_carrera,
                    c.alias_carrera || '',
                    c.codigo_carrera || '',
                    c.autoridad?.nombre_completo || '',
                    c.autoridad?.id_sigafi || ''
                ].join(' ')
            );
            return haystack.includes(term);
        });
    }, [resumen, searchCarrera, estadoFiltro]);

    const handleDesignatedOrCloned = async () => {
        await fetchResumen();
        if (onAutoridadesChanged) {
            await onAutoridadesChanged();
        }
    };

    const handleRatificar = async (
        cargo: CargoCurricularTipo,
        autoridad: AutoridadPeriodoItemDto,
        idCarrera: number | null,
        contextoLabel: string
    ) => {
        if (!resumen) return;
        const key = `${cargo}-${idCarrera ?? 'inst'}`;
        setRatifyingKey(key);
        try {
            await carreraCurricularService.designarAutoridadPeriodo({
                id_periodo: resumen.id_periodo,
                cargo_curricular: cargo,
                id_carrera: idCarrera,
                id_sigafi: autoridad.id_sigafi,
                nombre_completo: autoridad.nombre_completo
            });
            addToast(
                'Autoridad ratificada',
                `${autoridad.nombre_completo} quedó configurado oficialmente en ${contextoLabel} para ${resumen.detalle_periodo || resumen.id_periodo}.`,
                'success'
            );
            await handleDesignatedOrCloned();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error ||
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'No se pudo ratificar la autoridad en el período.';
            addToast('Error al ratificar', msg, 'error');
        } finally {
            setRatifyingKey(null);
        }
    };

    const renderEstadoOrigen = (aut: AutoridadPeriodoItemDto | null) => {
        if (!aut) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-zinc-600" />
                    <span>Sin asignar</span>
                </span>
            );
        }
        if (aut.es_heredada) {
            return (
                <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Respaldo ({aut.id_periodo || 'Base'})</span>
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Configurado en período</span>
            </span>
        );
    };

    const renderCargoInstitucionalCard = (
        titulo: string,
        cargo: 'RECTOR' | 'VICERRECTOR' | 'COORD_ACADEMICO',
        autoridad: AutoridadPeriodoItemDto | null,
        canEdit: boolean
    ) => {
        const ratKey = `${cargo}-inst`;
        const isRatifying = ratifyingKey === ratKey;
        return (
            <div className="bento-card static p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                        <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            {titulo}
                        </div>
                        <div className="text-sm font-semibold text-text-main truncate">
                            {autoridad ? autoridad.nombre_completo : 'Sin designación registrada'}
                        </div>
                        {autoridad && (
                            <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                                CI {autoridad.id_sigafi} · Designado el {formatFechaDesignacion(autoridad.fecha_designacion)}
                            </div>
                        )}
                    </div>
                    {canEdit && (
                        <div className="flex items-center gap-2 shrink-0">
                            {autoridad && autoridad.es_heredada && (
                                <button
                                    type="button"
                                    disabled={isRatifying}
                                    onClick={() => handleRatificar(cargo, autoridad, null, titulo)}
                                    className="btn-vercel-secondary shrink-0 disabled:opacity-40"
                                >
                                    {isRatifying ? 'Ratificando...' : 'Ratificar'}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    setModalTarget({
                                        cargo,
                                        idCarrera: null,
                                        nombreCarrera: titulo,
                                        actualSigafi: autoridad?.id_sigafi ?? null,
                                        actualEsHeredada: Boolean(autoridad?.es_heredada)
                                    })
                                }
                                className="btn-vercel-secondary shrink-0"
                            >
                                {autoridad ? 'Cambiar' : 'Designar'}
                            </button>
                        </div>
                    )}
                </div>
                <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-xs">
                    {renderEstadoOrigen(autoridad)}
                    {!canEdit && (
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500">Solo lectura</span>
                    )}
                </div>
            </div>
        );
    };

    if (loadingPeriodos && !resumen) {
        return (
            <div className="space-y-4">
                <div className="h-14 rounded-xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                <div className="h-40 rounded-xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                <div className="h-64 rounded-xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Barra superior: Selector de período + estado + acción de clonación */}
            <div className="bento-card static p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-full sm:w-80">
                        <PeriodoSelect
                            value={selectedPeriodo}
                            onChange={val => setSelectedPeriodo(val)}
                            periodos={periodos}
                            showCode
                            activeBadgeText="Vigente"
                            placeholder="Seleccionar período académico..."
                        />
                    </div>

                    {resumen && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-dim">
                            <span className="inline-flex items-center gap-1.5 font-medium text-text-main">
                                <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                        resumen.es_periodo_activo
                                            ? 'bg-emerald-500'
                                            : 'bg-[#0070f3]'
                                    }`}
                                />
                                <span>
                                    {resumen.es_periodo_activo
                                        ? 'Período activo (sincroniza RBAC)'
                                        : 'Período histórico / futuro (no altera RBAC vigente)'}
                                </span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                                {resumen.total_configuradas_periodo} designaciones propias · {statsCarreras.configuradas}/{statsCarreras.total} carreras configuradas
                            </span>
                        </div>
                    )}
                </div>

                {canManageUpperAuthorities && resumen && periodos.length > 1 && (
                    <button
                        type="button"
                        disabled={loadingResumen}
                        onClick={() => setIsClonarOpen(true)}
                        className="btn-vercel-secondary shrink-0 disabled:opacity-40"
                    >
                        Copiar de otro período
                    </button>
                )}
            </div>

            {loadingResumen && !resumen ? (
                <div className="h-64 rounded-xl bg-slate-100 dark:bg-zinc-900 animate-pulse" />
            ) : resumen ? (
                <div
                    className={`space-y-6 transition-opacity ${
                        loadingResumen ? 'opacity-60 pointer-events-none' : ''
                    }`}
                    aria-busy={loadingResumen}
                >
                    {/* Autoridades institucionales superiores */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {renderCargoInstitucionalCard(
                            'Rector',
                            'RECTOR',
                            resumen.rector ?? null,
                            canManageUpperAuthorities
                        )}
                        {renderCargoInstitucionalCard(
                            'Vicerrector Académico',
                            'VICERRECTOR',
                            resumen.vicerrector,
                            canManageUpperAuthorities
                        )}
                        {renderCargoInstitucionalCard(
                            'Coordinador Académico',
                            'COORD_ACADEMICO',
                            resumen.coordinador_academico,
                            true
                        )}
                    </div>

                    {/* Buscador + Filtros de estado + Tabla de Coordinadores por Carrera */}
                    <div className="space-y-3">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                                <h3 className="text-sm font-semibold text-text-main">
                                    Coordinadores por carrera ({resumen.coordinadores_carrera.length})
                                </h3>
                                <div className="flex items-center gap-4 text-xs">
                                    {(
                                        [
                                            { key: 'todas', label: `Todas (${statsCarreras.total})` },
                                            { key: 'configuradas', label: `Configuradas (${statsCarreras.configuradas})` },
                                            { key: 'respaldo', label: `Respaldo (${statsCarreras.respaldo})` },
                                            { key: 'sin_asignar', label: `Sin asignar (${statsCarreras.sinAsignar})` }
                                        ] as Array<{ key: EstadoFiltro; label: string }>
                                    ).map(f => (
                                        <button
                                            key={f.key}
                                            type="button"
                                            onClick={() => setEstadoFiltro(f.key)}
                                            className={`transition-colors cursor-pointer ${
                                                estadoFiltro === f.key
                                                    ? 'text-[#0070f3] dark:text-blue-400 font-semibold'
                                                    : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="relative w-full md:w-80">
                                <Search
                                    size={15}
                                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                />
                                <input
                                    type="text"
                                    value={searchCarrera}
                                    onChange={e => setSearchCarrera(e.target.value)}
                                    placeholder="Filtrar carrera, código o coordinador..."
                                    className="input-vercel !pl-10 !pr-9 !py-2 !text-xs"
                                />
                                {searchCarrera && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchCarrera('')}
                                        aria-label="Limpiar filtro"
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="bento-card static overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                        <th className="py-3 pl-5 pr-3">Carrera</th>
                                        <th className="py-3 px-3">Coordinador designado</th>
                                        <th className="py-3 px-3">Estado en período</th>
                                        <th className="py-3 pl-3 pr-5 text-right w-48">Acción</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                                    {carrerasFiltradas.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="py-8 text-center text-text-dim">
                                                No se encontraron carreras para el filtro ingresado.
                                            </td>
                                        </tr>
                                    ) : (
                                        carrerasFiltradas.map(item => {
                                            const ratKey = `COORD_CARRERA-${item.id_carrera}`;
                                            const isRatifying = ratifyingKey === ratKey;
                                            return (
                                                <tr
                                                    key={item.id_carrera}
                                                    className="hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors"
                                                >
                                                    <td className="py-3.5 pl-5 pr-3">
                                                        <div className="font-semibold text-text-main">
                                                            {item.nombre_carrera}
                                                        </div>
                                                        {(item.codigo_carrera || item.alias_carrera) && (
                                                            <div className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
                                                                {item.codigo_carrera || item.alias_carrera}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-3.5 px-3">
                                                        {item.autoridad ? (
                                                            <div>
                                                                <div className="font-medium text-text-main">
                                                                    {item.autoridad.nombre_completo}
                                                                </div>
                                                                <div className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
                                                                    CI {item.autoridad.id_sigafi} · {formatFechaDesignacion(item.autoridad.fecha_designacion)}
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-text-dim">Sin coordinador asignado</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3.5 px-3 whitespace-nowrap">
                                                        {renderEstadoOrigen(item.autoridad)}
                                                    </td>
                                                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center gap-2">
                                                            {item.autoridad && item.autoridad.es_heredada && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isRatifying}
                                                                    onClick={() =>
                                                                        handleRatificar(
                                                                            'COORD_CARRERA',
                                                                            item.autoridad!,
                                                                            item.id_carrera,
                                                                            item.nombre_carrera
                                                                        )
                                                                    }
                                                                    className="btn-vercel-secondary !px-3 !py-1.5 disabled:opacity-40"
                                                                >
                                                                    {isRatifying ? 'Ratificando...' : 'Ratificar'}
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setModalTarget({
                                                                        cargo: 'COORD_CARRERA',
                                                                        idCarrera: item.id_carrera,
                                                                        nombreCarrera: item.nombre_carrera,
                                                                        actualSigafi: item.autoridad?.id_sigafi ?? null,
                                                                        actualEsHeredada: Boolean(item.autoridad?.es_heredada)
                                                                    })
                                                                }
                                                                className="btn-vercel-secondary !px-3 !py-1.5"
                                                            >
                                                                {item.autoridad ? 'Cambiar' : 'Designar'}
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
                    </div>
                </div>
            ) : null}

            {modalTarget && resumen && (
                <DesignarCoordinadorModal
                    isOpen={Boolean(modalTarget)}
                    cargoCurricular={modalTarget.cargo}
                    idCarrera={modalTarget.idCarrera}
                    nombreCarrera={modalTarget.nombreCarrera}
                    idPeriodo={resumen.id_periodo}
                    detallePeriodo={resumen.detalle_periodo}
                    esPeriodoActivo={resumen.es_periodo_activo}
                    coordinadorActualSigafi={modalTarget.actualSigafi}
                    coordinadorActualEsHeredado={modalTarget.actualEsHeredada}
                    onClose={() => setModalTarget(null)}
                    onDesignated={handleDesignatedOrCloned}
                />
            )}

            {resumen && (
                <ClonarAutoridadesPeriodoModal
                    isOpen={isClonarOpen}
                    idPeriodoDestino={resumen.id_periodo}
                    detallePeriodoDestino={resumen.detalle_periodo}
                    esPeriodoDestinoActivo={resumen.es_periodo_activo}
                    periodos={periodos}
                    onClose={() => setIsClonarOpen(false)}
                    onCloned={handleDesignatedOrCloned}
                />
            )}
        </div>
    );
};
