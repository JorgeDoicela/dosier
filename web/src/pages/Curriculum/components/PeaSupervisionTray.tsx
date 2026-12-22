import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Search,
    RefreshCw,
    BookOpen,
    AlertCircle,
    CheckCircle2
} from 'lucide-react';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { PeriodoSelect } from '../../../components/Common/PeriodoSelect';
import { BatchDownloadBar } from '../../../components/Common/BatchDownloadBar';
import { useBatchSelection } from '../../../hooks/useBatchSelection';
import { useAuth } from '../../../api/AuthContext';
import { useRealtimeSync } from '../../../hooks/useRealtimeSync';
import { getBandejaPeas, type PeaBandejaItemDto } from '../../../services/peaService';
import { usePeriodosAcademicos } from '../../../hooks/usePeriodosAcademicos';
import {
    normalizePeaStatus,
    isPeaBorrador,
    isPeaEnRevision,
    isPeaAvalado,
    isPeaPendienteParaRol,
    isPeaAprobadoParaRol,
    getPeaMetricsForRole,
    getPeaNavegacion,
    getPeaStatusDescriptor,
    formatModalidad
} from '../utils/peaStatusWorkflow';
import {
    recordRecentSubjectOpen,
    sortSubjectsByRecentOpen
} from '../../../utils/recentSubjectStorage';
import {
    extractSemesterOptions,
    groupItemsBySemester,
    matchesSemesterFilter,
    normalizeSemesterInfo
} from '../utils/semesterGrouping';
import { SemesterSectionList } from './SemesterSectionGroup';

export const PeaSupervisionTray: React.FC = () => {
    const navigate = useNavigate();
    const { user, isAdmin, isCoordCarrera, isCoordAcad, isVicerrector } = useAuth();

    const { periodos, periodoActivo, loading: loadingPeriodos } = usePeriodosAcademicos();
    const [peas, setPeas] = useState<PeaBandejaItemDto[]>([]);
    const [selectedPeriodo, setSelectedPeriodo] = useState<string>('');
    const [selectedCarrera, setSelectedCarrera] = useState<string>('todas');
    const [selectedSemestre, setSelectedSemestre] = useState<string>('todos');
    const [selectedModalidad, setSelectedModalidad] = useState<string>('todas');
    const [selectedEstado, setSelectedEstado] = useState<string>('todos');
    // Tab por defecto: 'por_revisar' para que las autoridades vean directamente su bandeja de trabajo operativo pendiente
    const [workflowTab, setWorkflowTab] = useState<'por_revisar' | 'en_redaccion' | 'aprobados' | 'todos'>('por_revisar');
    const [search, setSearch] = useState<string>('');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    // Función de recarga de PEAs con soporte silencioso para tiempo real
    const recargarPeas = useCallback(async (periodoId?: string, silent = false) => {
        if (!silent) {
            setLoading(true);
        }
        setError(null);
        try {
            const data = await getBandejaPeas({
                idPeriodo: periodoId || undefined
            });
            setPeas(Array.isArray(data) ? data : []);
        } catch (err: any) {
            console.error('[DOSIER] Error al sincronizar bandeja de PEAs:', err);
            if (!silent) {
                setError('No se pudo cargar la información de supervisión de PEAs. Verifique la conexión con el servidor.');
            }
        } finally {
            if (!silent) {
                setLoading(false);
            }
        }
    }, []);

    // Inicializar período activo oficial desde el SSOT y cargar PEAs
    useEffect(() => {
        if (loadingPeriodos) return;
        const initialPeriod = selectedPeriodo || periodoActivo?.id_periodo || '';
        if (initialPeriod && !selectedPeriodo) {
            setSelectedPeriodo(initialPeriod);
        }
        recargarPeas(initialPeriod, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadingPeriodos, periodoActivo]);

    const [recentsVersion, setRecentsVersion] = useState<number>(0);

    // Listener para reordenamiento reactivo cuando se abre una asignatura en cualquier pestaña o modal
    useEffect(() => {
        const handleRecents = () => setRecentsVersion(v => v + 1);
        window.addEventListener('dosier-recents-updated', handleRecents);
        window.addEventListener('dosier-project-preferences-changed', handleRecents);
        return () => {
            window.removeEventListener('dosier-recents-updated', handleRecents);
            window.removeEventListener('dosier-project-preferences-changed', handleRecents);
        };
    }, []);

    // Sincronización continua en tiempo real (SignalR, visibilidad de pestaña y heartbeat pasivo)
    useRealtimeSync({
        onSync: () => {
            if (selectedPeriodo) {
                recargarPeas(selectedPeriodo, true);
            }
        },
        events: ['dosier-projects-changed'],
        heartbeatIntervalMs: 20000
    });

    const handlePeriodoChange = async (val: string | number) => {
        const idStr = String(val);
        setSelectedPeriodo(idStr);
        await recargarPeas(idStr, false);
    };

    // Cambiar de pestaña y sincronizar coherencia de filtros
    const handleWorkflowTabChange = (tab: 'por_revisar' | 'en_redaccion' | 'aprobados' | 'todos') => {
        setWorkflowTab(tab);
        setSelectedEstado('todos');
    };

    // Carreras únicas encontradas
    const carrerasDisponibles = useMemo(() => {
        const map = new Map<number, string>();
        peas.forEach(p => {
            if (p.id_carrera && p.nombre_carrera) {
                map.set(p.id_carrera, p.nombre_carrera);
            }
        });
        return Array.from(map.entries()).map(([id, nombre]) => ({ id, nombre }));
    }, [peas]);

    // Los Coordinadores de Carrera tienen jurisdicción exclusiva sobre su propia carrera; no requieren filtro redundante
    const puedeFiltrarCarreras = !isCoordCarrera && carrerasDisponibles.length > 1;

    // Semestres disponibles ordenados cronológicamente
    const semestresDisponibles = useMemo(
        () => extractSemesterOptions(peas, p => ({ raw: p.semestre_nivel })),
        [peas]
    );

    useEffect(() => {
        if (selectedSemestre !== 'todos' && !semestresDisponibles.some(s => s.value === selectedSemestre)) {
            setSelectedSemestre('todos');
        }
    }, [semestresDisponibles, selectedSemestre]);

    const modalidadesDisponibles = useMemo(() => {
        const unique = new Set<string>();
        peas.forEach(p => {
            const mod = formatModalidad(p.modalidad);
            if (mod) unique.add(mod);
        });
        return Array.from(unique).sort((a, b) => a.localeCompare(b));
    }, [peas]);

    useEffect(() => {
        if (selectedModalidad !== 'todas' && !modalidadesDisponibles.includes(selectedModalidad)) {
            setSelectedModalidad('todas');
        }
    }, [modalidadesDisponibles, selectedModalidad]);

    // Contexto de roles institucional para las reglas unificadas de dominio
    const roleContext = useMemo(() => ({
        isAdmin,
        isCoordCarrera,
        isCoordAcad,
        isVicerrector
    }), [isAdmin, isCoordCarrera, isCoordAcad, isVicerrector]);

    // Métricas centralizadas de supervisión curricular
    const stats = useMemo(() => {
        const m = getPeaMetricsForRole(peas, roleContext, user);
        return {
            total: m.total,
            porRevisar: m.pendientes,
            enRedaccion: m.enElaboracion,
            aprobados: m.aprobados
        };
    }, [peas, roleContext, user]);

    // Filtrado en memoria por búsqueda, carrera, semestre y estado, ordenando por apertura reciente del usuario
    const filteredPeas = useMemo(() => {
        const list = peas.filter(p => {
            const query = search.trim().toLowerCase();
            const semInfo = normalizeSemesterInfo(p.semestre_nivel);
            const matchSearch = !query ||
                (p.nombre_asignatura && p.nombre_asignatura.toLowerCase().includes(query)) ||
                (p.codigo_asignatura && p.codigo_asignatura.toLowerCase().includes(query)) ||
                (p.nombre_docente_elaborador && p.nombre_docente_elaborador.toLowerCase().includes(query)) ||
                (p.nombre_carrera && p.nombre_carrera.toLowerCase().includes(query)) ||
                (p.semestre_nivel && p.semestre_nivel.toLowerCase().includes(query)) ||
                semInfo.label.toLowerCase().includes(query);

            const matchCarrera = selectedCarrera === 'todas' || String(p.id_carrera) === selectedCarrera;
            const matchSemestre = matchesSemesterFilter(selectedSemestre, p.semestre_nivel);
            const matchModalidad = selectedModalidad === 'todas' ||
                formatModalidad(p.modalidad).toLowerCase() === selectedModalidad.toLowerCase();

            let matchWorkflow = true;
            if (workflowTab === 'por_revisar') {
                matchWorkflow = isPeaPendienteParaRol(p.estado, roleContext);
            } else if (workflowTab === 'en_redaccion') {
                matchWorkflow = isPeaBorrador(p.estado) || normalizePeaStatus(p.estado) === 'Observado';
            } else if (workflowTab === 'aprobados') {
                matchWorkflow = isPeaAprobadoParaRol(p.estado, roleContext);
            }

            const matchEstado = selectedEstado === 'todos' ||
                normalizePeaStatus(p.estado) === normalizePeaStatus(selectedEstado);

            return matchSearch && matchCarrera && matchSemestre && matchModalidad && matchWorkflow && matchEstado;
        });

        return sortSubjectsByRecentOpen(list);
    }, [peas, search, selectedCarrera, selectedSemestre, selectedModalidad, selectedEstado, workflowTab, recentsVersion, roleContext]);

    const peasPorSemestre = useMemo(
        () => groupItemsBySemester(filteredPeas, p => ({ raw: p.semestre_nivel })),
        [filteredPeas]
    );

    const batch = useBatchSelection({
        visibleUuids: useMemo(() => filteredPeas.map(p => p.uuid).filter(Boolean), [filteredPeas]),
        totalMatchingCount: filteredPeas.length,
        filterKey: `${selectedPeriodo}|${selectedCarrera}|${selectedSemestre}|${selectedModalidad}|${selectedEstado}|${workflowTab}|${search}`
    });

    const handleAbrirPea = (item: PeaBandejaItemDto | string) => {
        const uuid = typeof item === 'string' ? item : item.uuid;
        if (typeof item === 'object') {
            recordRecentSubjectOpen({
                uuid: item.uuid,
                id_pea: item.id_pea,
                id_asignacion: item.id_asignacion
            });
        } else {
            recordRecentSubjectOpen({ uuid });
        }
        navigate(`/documentacion/revision-tecnica/${uuid}`);
    };

    const handleAbrirEditor = (item: PeaBandejaItemDto | string) => {
        const uuid = typeof item === 'string' ? item : item.uuid;
        if (typeof item === 'object') {
            recordRecentSubjectOpen({
                uuid: item.uuid,
                id_pea: item.id_pea,
                id_asignacion: item.id_asignacion
            });
        } else {
            recordRecentSubjectOpen({ uuid });
        }
        navigate(`/documentacion/workspace/PEA_OFICIAL/${uuid}?edit=pea-oficial`);
    };

    // Verificar si el usuario autenticado tiene permiso de edición directa sobre este PEA
    const puedeEditarDocumento = (p: PeaBandejaItemDto): boolean => {
        // Cuando el documento está siendo revisado o no está en borrador, no se permite editar directamente
        if (!isPeaBorrador(p.estado)) return false;
        if (isAdmin) return true;
        if (user?.id_sigafi && p.id_docente_elaborador && user.id_sigafi === p.id_docente_elaborador) {
            return true;
        }
        return false;
    };

    return (
        <div className="space-y-6">
            {/* ── BARRA DE FILTROS Y CONTROLES (ARRIBA, DIRECTA SIN CAJA ENVOLVENTE) ── */}
            <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
                <div className="relative flex-1">
                    <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Buscar por asignatura, código institucional, docente o carrera..."
                        className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-[#0070f3]"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Filtro de Carrera (Oculto para Coordinadores de Carrera que solo tienen su propia carrera) */}
                    {puedeFiltrarCarreras && (
                        <div className="w-48 sm:w-52">
                            <GeistSelect
                                value={selectedCarrera}
                                onChange={val => setSelectedCarrera(String(val))}
                                options={[
                                    { value: 'todas', label: 'Todas las Carreras' },
                                    ...carrerasDisponibles.map(c => ({ value: String(c.id), label: c.nombre }))
                                ]}
                                placeholder="Carrera..."
                            />
                        </div>
                    )}

                    {/* Filtro de Semestre */}
                    {semestresDisponibles.length > 0 && (
                        <div className="w-44 sm:w-48">
                            <GeistSelect
                                value={selectedSemestre}
                                onChange={val => setSelectedSemestre(String(val))}
                                options={[
                                    { value: 'todos', label: 'Todos los Semestres' },
                                    ...semestresDisponibles.map(s => ({ value: s.value, label: s.label }))
                                ]}
                                placeholder="Semestre..."
                            />
                        </div>
                    )}

                    {/* Filtro de Modalidad */}
                    {modalidadesDisponibles.length > 1 && (
                        <div className="w-44">
                            <GeistSelect
                                value={selectedModalidad}
                                onChange={val => setSelectedModalidad(String(val))}
                                options={[
                                    { value: 'todas', label: 'Todas las Modalidades' },
                                    ...modalidadesDisponibles.map(m => ({ value: m, label: m }))
                                ]}
                                placeholder="Modalidad..."
                            />
                        </div>
                    )}

                    {/* Filtro de Estado Específico */}
                    <div className="w-44 sm:w-48">
                        <GeistSelect
                            value={selectedEstado}
                            onChange={val => setSelectedEstado(String(val))}
                            options={[
                                { value: 'todos', label: 'Todos los Estados' },
                                ...(workflowTab === 'por_revisar' ? [
                                    { value: 'EnRevision', label: 'En Revisión Técnica' },
                                    { value: 'Corregido', label: 'Corregido por Docente' }
                                ] : workflowTab === 'en_redaccion' ? [
                                    { value: 'Borrador', label: 'En Redacción (Borrador)' },
                                    { value: 'Observado', label: 'En Subsanación Docente' },
                                    { value: 'NoIniciado', label: 'Sin Inicializar' }
                                ] : workflowTab === 'aprobados' ? [
                                    { value: 'RevisadoCoord', label: 'Aprobación de Carrera' },
                                    { value: 'RevisadoAcad', label: 'Aprobación Académica' },
                                    { value: 'Aprobado', label: 'Aprobado / Legalizado' }
                                ] : [
                                    ...(isAdmin ? [{ value: 'Borrador', label: 'Borrador Docente' }] : []),
                                    { value: 'EnRevision', label: 'En Revisión Técnica' },
                                    { value: 'Observado', label: 'En Subsanación Docente' },
                                    { value: 'Corregido', label: 'Corregido por Docente' },
                                    { value: 'RevisadoCoord', label: 'Aprobación de Carrera' },
                                    { value: 'RevisadoAcad', label: 'Aprobación Académica' },
                                    { value: 'Aprobado', label: 'Aprobado / Legalizado' }
                                ])
                            ]}
                            placeholder="Estado..."
                        />
                    </div>

                    {/* Selector de Período Lectivo */}
                    <div className="w-56 sm:w-64">
                        <PeriodoSelect
                            value={selectedPeriodo}
                            onChange={handlePeriodoChange}
                            periodos={periodos}
                            placeholder="Período Lectivo..."
                        />
                    </div>

                    {(search || (puedeFiltrarCarreras && selectedCarrera !== 'todas') || selectedSemestre !== 'todos' || selectedModalidad !== 'todas' || selectedEstado !== 'todos') && (
                        <button
                            onClick={() => {
                                setSearch('');
                                setSelectedCarrera('todas');
                                setSelectedSemestre('todos');
                                setSelectedModalidad('todas');
                                setSelectedEstado('todos');
                            }}
                            className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline cursor-pointer px-1"
                        >
                            Restablecer
                        </button>
                    )}
                </div>
            </div>

            {/* ── Riel Plano Continuo de Pestañas de Selección de Workflow ── */}
            <div className="border-b border-slate-200 dark:border-zinc-800">
                <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Bandejas de supervisión del PEA">
                    <button
                        type="button"
                        onClick={() => handleWorkflowTabChange('por_revisar')}
                        className={`pb-2.5 pt-2 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                            workflowTab === 'por_revisar'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <span>Por revisar</span>
                        {stats.porRevisar > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                {stats.porRevisar}
                            </span>
                        ) : (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-medium bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400">
                                0
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => handleWorkflowTabChange('aprobados')}
                        className={`pb-2.5 pt-2 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                            workflowTab === 'aprobados'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <span>Aprobados</span>
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                            {stats.aprobados}
                        </span>
                    </button>

                    {(isAdmin || isVicerrector) && (
                        <button
                            type="button"
                            onClick={() => handleWorkflowTabChange('en_redaccion')}
                            className={`pb-2.5 pt-2 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                                workflowTab === 'en_redaccion'
                                    ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                            }`}
                        >
                            <span>En redacción docente</span>
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-medium bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400">
                                {stats.enRedaccion}
                            </span>
                        </button>
                    )}

                    {(isAdmin || isVicerrector) && (
                        <button
                            type="button"
                            onClick={() => handleWorkflowTabChange('todos')}
                            className={`pb-2.5 pt-2 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                                workflowTab === 'todos'
                                    ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                            }`}
                        >
                            <span>Todas las Asignaturas</span>
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-medium bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400">
                                {stats.total}
                            </span>
                        </button>
                    )}
                </nav>
            </div>

            {/* ── BARRA DE DESCARGA EN LOTE SEGÚN FILTRO ── */}
            {!loading && !error && filteredPeas.length > 0 && (
                <BatchDownloadBar
                    totalMatchingCount={filteredPeas.length}
                    effectiveCount={batch.effectiveCount}
                    allMatchingFilter={batch.allMatchingFilter}
                    selectedUuids={batch.selectedUuidList}
                    resolvedFilterUuids={filteredPeas.map(p => p.uuid).filter(Boolean)}
                    isAllVisibleSelected={batch.isAllVisibleSelected}
                    onToggleAllVisible={batch.toggleAllVisible}
                    onSelectAllMatching={batch.selectAllMatching}
                    onClearSelection={batch.clearSelection}
                    filterPayload={{
                        id_periodo: selectedPeriodo || null,
                        id_carrera: selectedCarrera !== 'todas' ? Number(selectedCarrera) : null,
                        estado: selectedEstado !== 'todos' ? selectedEstado : null,
                        modalidad: selectedModalidad !== 'todas' ? selectedModalidad : null,
                        search: search.trim() || null
                    }}
                />
            )}

            {/* ── ESTADOS DE CARGA Y ERROR ── */}
            {error && (
                <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-400 text-sm flex items-center gap-3">
                    <AlertCircle size={18} className="shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{error}</span>
                </div>
            )}

            {/* ── BANDEJA DE PEAS (RENDERIZADO DUAL: CUADROS O LISTA) ── */}
            {loading ? (
                <div className="py-16 text-center text-zinc-400 text-xs flex flex-col items-center gap-2">
                    <RefreshCw size={20} className="animate-spin text-[#0070f3]" />
                    <span>Consultando instrumentos curriculares registrados...</span>
                </div>
            ) : filteredPeas.length === 0 ? (
                <div className="bg-white dark:bg-zinc-950 rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 p-12 text-center text-zinc-500 text-xs space-y-2">
                    {workflowTab === 'por_revisar' ? (
                        <>
                            <CheckCircle2 size={30} className="mx-auto text-emerald-500 dark:text-emerald-400" />
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">Bandeja de revisión al día</p>
                            <p className="max-w-md mx-auto text-zinc-500 dark:text-zinc-400 text-[11px]">
                                No hay Programas de Estudio pendientes de revisión técnica. Las asignaturas remitidas por los docentes han sido atendidas o no registran requerimientos.
                            </p>
                        </>
                    ) : (
                        <>
                            <BookOpen size={28} className="mx-auto text-zinc-400" />
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">No se encontraron Programas de Estudio (PEA)</p>
                            <p className="max-w-md mx-auto text-zinc-500 dark:text-zinc-400 text-[11px]">
                                No existen instrumentos para los criterios y filtros seleccionados en este período lectivo.
                            </p>
                        </>
                    )}
                </div>
            ) : viewMode === 'grid' ? (
                /* ── MODO CUADROS / TARJETAS AGRUPADOS POR SEMESTRE ── */
                <SemesterSectionList
                    groups={peasPorSemestre}
                    className="pt-4"
                    renderGroupContent={(groupPeas) => (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {groupPeas.map(pea => {
                                const descriptor = getPeaStatusDescriptor(pea.estado, { esSupervisor: true });

                                return (
                                    <div
                                        key={pea.uuid}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => handleAbrirPea(pea)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handleAbrirPea(pea);
                                            }
                                        }}
                                        className="group rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 hover:border-[#0070f3] dark:hover:border-blue-500 hover:shadow-md transition-all flex flex-col justify-between space-y-4 text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0070f3] focus:ring-offset-2 dark:focus:ring-offset-zinc-950"
                                    >
                                        {/* Encabezado de la Tarjeta */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <input
                                                        type="checkbox"
                                                        aria-label={`Seleccionar ${pea.nombre_asignatura}`}
                                                        checked={batch.isSelected(pea.uuid)}
                                                        onClick={e => e.stopPropagation()}
                                                        onChange={() => batch.toggleOne(pea.uuid)}
                                                        className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3] shrink-0 cursor-pointer"
                                                    />
                                                    <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium truncate">
                                                        <span className="truncate">{pea.nombre_carrera}</span>
                                                    </div>
                                                </div>
                                                <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${descriptor.textClass} shrink-0`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${descriptor.dotClass}`} />
                                                    {descriptor.label}
                                                </span>
                                            </div>

                                            {/* Nombre de la Asignatura */}
                                            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0070f3] dark:group-hover:text-blue-400 transition-colors leading-snug line-clamp-2">
                                                {pea.nombre_asignatura}
                                            </h3>

                                            {/* Docente Elaborador */}
                                            <div className="text-xs text-zinc-600 dark:text-zinc-400 pt-0.5 truncate">
                                                <span>{pea.nombre_docente_elaborador || 'Docente Responsable'}</span>
                                            </div>

                                            {/* Metadatos Curriculares: Nivel y Modalidad según BD */}
                                            <div className="flex items-center justify-between gap-2 pt-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                                                    {pea.semestre_nivel && <span>{pea.semestre_nivel}</span>}
                                                    {pea.semestre_nivel && <span className="text-zinc-300 dark:text-zinc-700">·</span>}
                                                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                                        {formatModalidad(pea.modalidad)}
                                                    </span>
                                                </div>
                                                {pea.total_observaciones_pendientes > 0 && pea.estado === 'Observado' && (
                                                    <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 shrink-0">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                        {pea.total_observaciones_pendientes} Obs.
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                />
            ) : (
                /* ── MODO LISTA TABULAR AGRUPADO POR SEMESTRE ── */
                <SemesterSectionList
                    groups={peasPorSemestre}
                    className="pt-4"
                    renderGroupContent={(groupPeas) => (
                        <div className="space-y-2.5">
                            {groupPeas.map(pea => {
                                const descriptor = getPeaStatusDescriptor(pea.estado, { esSupervisor: true });
                                const esBorrador = isPeaBorrador(pea.estado);
                                const esEnRevision = isPeaEnRevision(pea.estado);
                                const esAutorOAdmin = puedeEditarDocumento(pea);

                                return (
                                    <div
                                        key={pea.uuid}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => handleAbrirPea(pea)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handleAbrirPea(pea);
                                            }
                                        }}
                                        className="group bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-900/60 hover:border-[#0070f3] dark:hover:border-blue-500 p-4 rounded-xl border border-slate-200 dark:border-zinc-800 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0070f3]"
                                    >
                                        {/* Bloque de Asignatura y Carrera */}
                                        <div className="space-y-1.5 flex-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2.5">
                                                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0070f3] dark:group-hover:text-blue-400 transition-colors tracking-tight truncate">
                                                    {pea.nombre_asignatura}
                                                </h3>
                                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border ${descriptor.borderClass} ${descriptor.badgeBgClass} ${descriptor.textClass}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${descriptor.dotClass}`} />
                                                    {descriptor.label}
                                                </span>
                                                {pea.total_observaciones_pendientes > 0 && pea.estado === 'Observado' && (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                        {pea.total_observaciones_pendientes} Obs. Pendiente{pea.total_observaciones_pendientes > 1 ? 's' : ''}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                                                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                                    {pea.nombre_carrera}
                                                </span>
                                                <span>·</span>
                                                <span>
                                                    {pea.nombre_docente_elaborador || 'Docente Responsable'}
                                                </span>
                                                <span>·</span>
                                                <span className="font-mono">
                                                    {pea.total_horas_asignatura}h ({pea.creditos} Créditos)
                                                </span>
                                                {pea.semestre_nivel && (
                                                    <>
                                                        <span>·</span>
                                                        <span>{pea.semestre_nivel}</span>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        {/* Acciones (Solo Texto) */}
                                        <div className="flex items-center gap-2 shrink-0">
                                            {esAutorOAdmin && esBorrador && (
                                                <button
                                                    type="button"
                                                    onClick={e => {
                                                        e.stopPropagation();
                                                        handleAbrirEditor(pea);
                                                    }}
                                                    className="h-8 px-2.5 text-xs rounded-md font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer border border-zinc-200 dark:border-zinc-800"
                                                    title="Editar contenido curricular del PEA"
                                                >
                                                    Editar
                                                </button>
                                            )}

                                            {esBorrador ? (
                                                <button
                                                    type="button"
                                                    onClick={e => {
                                                        e.stopPropagation();
                                                        handleAbrirPea(pea);
                                                    }}
                                                    className="h-8 px-3 text-xs rounded-md font-medium text-slate-700 dark:text-zinc-300 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800 transition-colors cursor-pointer shadow-2xs"
                                                    title="Consultar avance de redacción docente (lectura previa a envío formal)"
                                                >
                                                    Consultar avance
                                                </button>
                                            ) : esEnRevision ? (
                                                <button
                                                    type="button"
                                                    onClick={e => {
                                                        e.stopPropagation();
                                                        handleAbrirPea(pea);
                                                    }}
                                                    className="h-8 px-3.5 text-xs rounded-md font-semibold text-white bg-[#0070f3] hover:bg-[#005bb5] transition-colors cursor-pointer shadow-xs"
                                                    title="Realizar revisión técnica curricular"
                                                >
                                                    Revisión Técnica
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={e => {
                                                        e.stopPropagation();
                                                        handleAbrirPea(pea);
                                                    }}
                                                    className="h-8 px-3 text-xs rounded-md font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer shadow-2xs"
                                                    title="Ver expediente curricular aprobado"
                                                >
                                                    Ver expediente
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                />
            )}
        </div>
    );
};
