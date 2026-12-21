import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../../../api/NotificationsContext';
import { useAuth } from '../../../api/AuthContext';
import { 
    getBandejaPeas, 
    cambiarEstadoPea, 
    agregarObservacionPea, 
    type PeaBandejaItemDto 
} from '../../../services/peaService';
import { 
    curriculumProjectService, 
    type DocenteCarreraDto 
} from '../../../services/curriculumProjectService';
import { usePeriodosAcademicos } from '../../../hooks/usePeriodosAcademicos';
import { ObservacionesDisciplinarModal } from './Modals/ObservacionesDisciplinarModal';
import { RecordatorioDocentesModal, type DocenteRezagadoItem } from './Modals/RecordatorioDocentesModal';
import { useRealtimeSync } from '../../../hooks/useRealtimeSync';
import { AuditoriaCacesModal } from './Modals/AuditoriaCacesModal';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { PageHeader } from '../../../components/Common/PageHeader';
import { SurfaceCard } from '../../../components/Common/SurfaceCard';
import { BatchDownloadBar } from '../../../components/Common/BatchDownloadBar';
import { useBatchSelection } from '../../../hooks/useBatchSelection';
import { 
    formatModalidad,
    isPeaPropio,
    isPeaBorrador,
    isPeaPendienteParaRol,
    isPeaRezagado,
    normalizePeaStatus,
    getPeaNavegacion,
    getPeaMetricsForRole
} from '../../Curriculum/utils/peaStatusWorkflow';
import { DocenteAgendaWidget } from './Components/DocenteAgendaWidget';
import { PendientesResumenCard } from './Components/PendientesResumenCard';
import { PortfolioPendientesWidget } from './Components/PortfolioPendientesWidget';
import {
    recordRecentSubjectOpen,
    sortSubjectsByRecentOpen
} from '../../../utils/recentSubjectStorage';
import {
    extractSemesterOptions,
    groupItemsBySemester,
    matchesSemesterFilter,
    normalizeSemesterInfo
} from '../../Curriculum/utils/semesterGrouping';
import { SemesterSectionList } from '../../Curriculum/components/SemesterSectionGroup';
import { getAvanceDetalle } from './Components/DocenteActividadesPanel';
import { 
    Search
} from 'lucide-react';

const SYNC_EVENTS = ['dosier-projects-changed'];

export const CoordCarreraDashboard: React.FC = () => {
    const { addToast } = useNotifications();
    const { user, isAdmin } = useAuth();
    const navigate = useNavigate();

    // Catálogos institucionales
    const [carreras, setCarreras] = useState<DocenteCarreraDto[]>([]);
    const [selectedCarreraId, setSelectedCarreraId] = useState<number | 'todas'>('todas');
    const { periodoActivo, loading: loadingPeriodos } = usePeriodosAcademicos();
    const [selectedPeriodo, setSelectedPeriodo] = useState<string>('');
    const [carrerasLoaded, setCarrerasLoaded] = useState<boolean>(false);
    const catalogsLoaded = carrerasLoaded && !loadingPeriodos;

    // Datos del workflow
    const [peas, setPeas] = useState<PeaBandejaItemDto[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [search, setSearch] = useState<string>('');
    const [filterSemestre, setFilterSemestre] = useState<string>('todos');
    const [filterTab, setFilterTab] = useState<'todos' | 'pendientes' | 'mis_materias'>('todos');

    // Modales
    const [observacionPea, setObservacionPea] = useState<PeaBandejaItemDto | null>(null);
    const [isRecordatorioOpen, setIsRecordatorioOpen] = useState(false);
    const [auditoriaPea, setAuditoriaPea] = useState<PeaBandejaItemDto | null>(null);

    const esSuperAutoridad = useMemo(() => {
        return !!(user?.administrador || 
            user?.roles?.includes('dosier_admin') || 
            user?.roles?.includes('dosier_vicerrector') || 
            user?.roles?.includes('dosier_coord_acad'));
    }, [user]);

    // Cargar catálogos iniciales de carreras
    useEffect(() => {
        let isMounted = true;
        Promise.all([
            curriculumProjectService.getDocenteCarreras().catch(() => []),
            curriculumProjectService.getCarrerasInstitucionales().catch(() => [])
        ]).then(([misCarrerasList, todasCarrerasList]) => {
            if (!isMounted) return;

            const carrerasDisponibles = (!esSuperAutoridad && misCarrerasList.length > 0)
                ? misCarrerasList
                : (todasCarrerasList.length > 0 ? todasCarrerasList : misCarrerasList);

            setCarreras(carrerasDisponibles);

            if (carrerasDisponibles.length > 0) {
                const primerId = carrerasDisponibles[0].id_carrera ?? carrerasDisponibles[0].idCarrera;
                if (primerId) {
                    setSelectedCarreraId(primerId);
                }
            }

            setCarrerasLoaded(true);
        });
        return () => { isMounted = false; };
    }, [esSuperAutoridad]);

    // Sincronizar período activo oficial desde el SSOT
    useEffect(() => {
        if (periodoActivo?.id_periodo && !selectedPeriodo) {
            setSelectedPeriodo(periodoActivo.id_periodo);
        }
    }, [periodoActivo, selectedPeriodo]);

    // Cargar PEAs de la bandeja según filtros
    const fetchPeas = useCallback(async (isSilent = false) => {
        if (!catalogsLoaded) return;
        if (!isSilent) setIsLoading(true);
        try {
            const params: { idPeriodo?: string; idCarrera?: number } = {};
            if (selectedPeriodo) params.idPeriodo = selectedPeriodo;
            if (selectedCarreraId !== 'todas') params.idCarrera = selectedCarreraId;

            const data = await getBandejaPeas(params);
            setPeas(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error al cargar PEAs de carrera:', error);
            if (!isSilent) setPeas([]);
        } finally {
            if (!isSilent) setIsLoading(false);
        }
    }, [catalogsLoaded, selectedPeriodo, selectedCarreraId]);

    useEffect(() => {
        if (catalogsLoaded) {
            fetchPeas();
        }
    }, [catalogsLoaded, fetchPeas]);

    // Sincronización continua en tiempo real
    const silentSync = useCallback(() => {
        fetchPeas(true);
    }, [fetchPeas]);

    useRealtimeSync({
        onSync: silentSync,
        events: SYNC_EVENTS
    });

    // Reglas de negocio unificadas: identificación de materias propias y cálculo de métricas
    const isMiMateria = useCallback((p: PeaBandejaItemDto) => {
        return isPeaPropio(p, user);
    }, [user]);

    const metrics = useMemo(() => {
        return getPeaMetricsForRole(peas, 'dosier_coord_carrera', user);
    }, [peas, user]);

    const pendientesCount = metrics.pendientes;
    const pendientesRevision = useMemo(() => {
        return peas.filter(p => isPeaPendienteParaRol(p.estado, 'dosier_coord_carrera'));
    }, [peas]);
    const misMaterias = useMemo(() => {
        return peas.filter(p => isPeaPropio(p, user));
    }, [peas, user]);
    const misMateriasCount = metrics.misMateriasCount;
    const misPendientes = useMemo(() => {
        return misMaterias.filter(p =>
            isPeaBorrador(p.estado) ||
            normalizePeaStatus(p.estado) === 'Observado' ||
            !p.firma_docente
        );
    }, [misMaterias]);

    const [recentsVersion, setRecentsVersion] = useState<number>(0);

    // Listener para reordenamiento reactivo cuando se abre una asignatura en cualquier pestaña
    useEffect(() => {
        const handleRecents = () => setRecentsVersion(v => v + 1);
        window.addEventListener('dosier-recents-updated', handleRecents);
        window.addEventListener('dosier-project-preferences-changed', handleRecents);
        return () => {
            window.removeEventListener('dosier-recents-updated', handleRecents);
            window.removeEventListener('dosier-project-preferences-changed', handleRecents);
        };
    }, []);

    const semestresDisponibles = useMemo(
        () => extractSemesterOptions(peas, p => ({ raw: p.semestre_nivel })),
        [peas]
    );

    useEffect(() => {
        if (filterSemestre !== 'todos' && !semestresDisponibles.some(s => s.value === filterSemestre)) {
            setFilterSemestre('todos');
        }
    }, [semestresDisponibles, filterSemestre]);

    // Filtrado en memoria basado en las reglas de negocio centralizadas
    const peasFiltrados = useMemo(() => {
        const filtrados = peas.filter(p => {
            const matchesTab = filterTab === 'todos'
                ? true
                : filterTab === 'pendientes'
                    ? isPeaPendienteParaRol(p.estado, 'dosier_coord_carrera')
                    : isPeaPropio(p, user);

            const query = search.trim().toLowerCase();
            const semInfo = normalizeSemesterInfo(p.semestre_nivel);
            const matchesSearch = !query ||
                p.nombre_asignatura.toLowerCase().includes(query) ||
                (p.nombre_docente_elaborador || '').toLowerCase().includes(query) ||
                (p.codigo_asignatura || '').toLowerCase().includes(query) ||
                (p.semestre_nivel || '').toLowerCase().includes(query) ||
                semInfo.label.toLowerCase().includes(query);

            const matchesSemestre = matchesSemesterFilter(filterSemestre, p.semestre_nivel);

            return matchesTab && matchesSearch && matchesSemestre;
        });

        return sortSubjectsByRecentOpen(filtrados);
    }, [peas, filterTab, search, filterSemestre, user, recentsVersion]);

    const peasPorSemestre = useMemo(
        () => groupItemsBySemester(peasFiltrados, p => ({ raw: p.semestre_nivel })),
        [peasFiltrados]
    );

    const batch = useBatchSelection({
        visibleUuids: useMemo(() => peasFiltrados.map(p => p.uuid).filter(Boolean), [peasFiltrados]),
        totalMatchingCount: peasFiltrados.length,
        filterKey: `${selectedPeriodo}|${selectedCarreraId}|${filterTab}|${searchQuery}`
    });

    // Navegación inteligente centralizada (editor si es propia vs mesa de revisión técnica)
    const handleAbrirRevision = (p: PeaBandejaItemDto) => {
        recordRecentSubjectOpen({ uuid: p.uuid, id_pea: p.id_pea });
        const nav = getPeaNavegacion(p, user, 'dosier_coord_carrera');
        navigate(nav.url);
    };

    // Registro formal de observaciones
    const handleObservacionGuardada = async (obs: string, seccion: string) => {
        if (!observacionPea) return;
        try {
            await agregarObservacionPea(observacionPea.id_pea, {
                rolObservador: 'Coordinador',
                seccionAfectada: seccion,
                texto: obs
            });
            addToast(
                'Observación Registrada',
                `Se guardó la observación técnica para "${observacionPea.nombre_asignatura}".`,
                'success'
            );
            setObservacionPea(null);
            await fetchPeas();
        } catch (error) {
            console.error('Error al guardar observación:', error);
            addToast('Error', 'No se pudo guardar la observación disciplinar.', 'error');
        }
    };

    // Docentes rezagados
    const docentesRezagados: DocenteRezagadoItem[] = useMemo(() => {
        return peas
            .filter(p => p.estado === 'Borrador' || p.estado === 'Observado' || !p.firma_docente)
            .map(p => ({
                nombre: p.nombre_docente_elaborador || 'Docente Responsable',
                asignatura: p.nombre_asignatura,
                carrera: p.nombre_carrera,
                email: `${(p.nombre_docente_elaborador || 'docente').toLowerCase().replace(/\s+/g, '.')}@istpet.edu.ec`,
                estado: p.estado === 'Observado' ? 'Con observaciones pendientes' : 'Borrador en formulación',
                dias_restantes: 4
            }));
    }, [peas]);

    const nombreCarreraActiva = useMemo(() => {
        if (selectedCarreraId === 'todas') return 'Todas las Carreras';
        const c = carreras.find(item => (item.id_carrera ?? item.idCarrera) === selectedCarreraId);
        return c?.carrera1 || c?.nombre_carrera || c?.carrera || 'Carrera Seleccionada';
    }, [carreras, selectedCarreraId]);

    return (
        <div className="space-y-6">
            <PageHeader
                title="Coordinación de Carrera"
                description="Revisión curricular, aprobación de materias y agenda de carrera."
                className="mb-0"
            >
                {carreras.length > 1 && (
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="w-56">
                            <GeistSelect
                                value={selectedCarreraId}
                                onChange={val => setSelectedCarreraId(val === 'todas' ? 'todas' : Number(val))}
                                options={[
                                    ...(esSuperAutoridad ? [{ value: 'todas', label: 'Todas las Carreras' }] : []),
                                    ...carreras.map(c => {
                                        const id = c.id_carrera ?? c.idCarrera ?? 0;
                                        const nombre = c.carrera1 || c.nombre_carrera || c.carrera || `Carrera ${id}`;
                                        return { value: id, label: nombre };
                                    })
                                ]}
                                placeholder="Carrera..."
                            />
                        </div>
                    </div>
                )}
            </PageHeader>

            {/* Layout de 2 Columnas (Estilo Docente) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Columna Izquierda: Asignaturas y Revisión Curricular */}
                <div className="lg:col-span-7">
                    <SurfaceCard padding="lg" className="space-y-4">
                        {/* Cabecera y Pestañas Minimalistas al ras */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-4">
                                <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                                    Asignaturas y Estado Curricular
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => navigate('/documentacion')}
                                    className="text-xs font-medium text-[#0070f3] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                                >
                                    Portafolio y supervisión
                                </button>
                            </div>

                            {/* Pestañas Planas sobre Riel */}
                            <div className="border-b border-slate-200 dark:border-zinc-800">
                                <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Filtros de coordinación de carrera">
                                    <button
                                        type="button"
                                        onClick={() => setFilterTab('todos')}
                                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap flex items-center gap-2 ${
                                            filterTab === 'todos'
                                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                        }`}
                                    >
                                        <span>Todas</span>
                                        <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">{peas.length}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFilterTab('pendientes')}
                                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap flex items-center gap-2 ${
                                            filterTab === 'pendientes'
                                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                        }`}
                                    >
                                        <span>Pendientes de aprobación</span>
                                        {pendientesCount > 0 && (
                                            <span className={`text-[11px] font-mono ${
                                                filterTab === 'pendientes'
                                                    ? 'text-[#0070f3] dark:text-blue-400'
                                                    : 'text-slate-400 dark:text-zinc-500'
                                            }`}>
                                                {pendientesCount}
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFilterTab('mis_materias')}
                                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap flex items-center gap-2 ${
                                            filterTab === 'mis_materias'
                                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                        }`}
                                    >
                                        <span>Mis asignaturas</span>
                                        <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">{misMateriasCount}</span>
                                    </button>
                                </nav>
                            </div>
                        </div>

                        {/* Buscador y Filtro de Semestre */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <div className="relative flex-1">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                                <input
                                    type="text"
                                    placeholder="Buscar asignatura, docente o código..."
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-[#0070f3]"
                                />
                            </div>
                            {semestresDisponibles.length > 0 && (
                                <div className="w-full sm:w-44 shrink-0">
                                    <GeistSelect
                                        value={filterSemestre}
                                        onChange={val => setFilterSemestre(String(val))}
                                        options={[
                                            { value: 'todos', label: 'Todos los Semestres' },
                                            ...semestresDisponibles.map(s => ({ value: s.value, label: s.label }))
                                        ]}
                                        placeholder="Semestre..."
                                    />
                                </div>
                            )}
                        </div>

                        {/* Barra de descarga en lote según filtro */}
                        {!isLoading && peasFiltrados.length > 0 && (
                            <BatchDownloadBar
                                totalMatchingCount={peasFiltrados.length}
                                effectiveCount={batch.effectiveCount}
                                allMatchingFilter={batch.allMatchingFilter}
                                selectedUuids={batch.selectedUuidList}
                                resolvedFilterUuids={peasFiltrados.map(p => p.uuid).filter(Boolean)}
                                isAllVisibleSelected={batch.isAllVisibleSelected}
                                onToggleAllVisible={batch.toggleAllVisible}
                                onSelectAllMatching={batch.selectAllMatching}
                                onClearSelection={batch.clearSelection}
                                filterPayload={{
                                    id_periodo: selectedPeriodo || null,
                                    id_carrera: selectedCarreraId !== 'todas' ? Number(selectedCarreraId) : null,
                                    search: searchQuery.trim() || null
                                }}
                            />
                        )}

                        {/* Lista Continua (Folio Idéntico a Docentes) */}
                        {isLoading ? (
                            <div className="space-y-3 py-2">
                                <div className="h-20 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                                <div className="h-20 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                                <div className="h-20 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                            </div>
                        ) : peasFiltrados.length === 0 ? (
                            <div className="py-10 text-center text-zinc-500 text-xs rounded-lg border border-dashed border-slate-200 dark:border-zinc-800">
                                No se encontraron asignaturas para este criterio.
                            </div>
                        ) : (
                            <SemesterSectionList
                                groups={peasPorSemestre}
                                variant="compact"
                                renderGroupContent={(groupPeas) => (
                                    <div className="divide-y divide-slate-100 dark:divide-zinc-900 -mx-2">
                                        {groupPeas.map(p => {
                                            const avance = getAvanceDetalle(p.estado);
                                            const esEnRevision = p.estado === 'EnRevision';
                                            const esObservado = p.estado === 'Observado';

                                            const accionTexto = esEnRevision
                                                ? 'Revisar'
                                                : esObservado
                                                ? 'Ver observaciones'
                                                : p.estado === 'Borrador'
                                                ? 'Ver avance'
                                                : 'Ver documento';

                                            return (
                                                <div
                                                    key={p.uuid}
                                                    onClick={() => handleAbrirRevision(p)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            handleAbrirRevision(p);
                                                        }
                                                    }}
                                                    tabIndex={0}
                                                    role="button"
                                                    className={`py-4 px-3 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer select-none space-y-2.5 ${
                                                        esObservado ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''
                                                    }`}
                                                >
                                                    {/* Fila Superior */}
                                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                                        <div className="flex items-start gap-2.5 min-w-0">
                                                            <input
                                                                type="checkbox"
                                                                aria-label={`Seleccionar ${p.nombre_asignatura}`}
                                                                checked={batch.isSelected(p.uuid)}
                                                                onClick={e => e.stopPropagation()}
                                                                onChange={() => batch.toggleOne(p.uuid)}
                                                                className="mt-0.5 rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3] shrink-0 cursor-pointer"
                                                            />
                                                            <div className="space-y-1 min-w-0">
                                                                <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                                                                    <span className="truncate">{p.nombre_carrera}</span>
                                                                    {p.semestre_nivel && (
                                                                        <>
                                                                            <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                                            <span>{p.semestre_nivel}</span>
                                                                        </>
                                                                    )}
                                                                    <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                                    <span>{formatModalidad(p.modalidad)}</span>
                                                                </div>

                                                                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-snug group-hover:text-[#0070f3] transition-colors">
                                                                    {p.nombre_asignatura}
                                                                </h3>

                                                                <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                                                                    <span className="truncate">{p.nombre_docente_elaborador || 'Docente Responsable'}</span>
                                                                    {isMiMateria(p) && (
                                                                        <span className="text-[11px] font-semibold text-[#0070f3] dark:text-blue-400 shrink-0">
                                                                            · Tú
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Botón de Acción Directa */}
                                                        <div className="shrink-0 pt-0.5 sm:pt-0">
                                                            <span
                                                                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-block ${
                                                                    esEnRevision
                                                                        ? 'bg-[#0070f3] hover:bg-[#005bb5] text-white'
                                                                        : esObservado
                                                                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200'
                                                                }`}
                                                            >
                                                                {accionTexto}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Barra de Progreso y Estado */}
                                                    <div className="space-y-1 pt-1">
                                                        <div className="flex items-center justify-end text-xs">
                                                            <span className={`font-mono text-xs font-semibold ${avance.colorTexto}`}>
                                                                {avance.etiqueta}
                                                            </span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                                                            <div
                                                                className={`h-full rounded-full transition-all duration-300 ${avance.colorBarra}`}
                                                                style={{ width: `${avance.porcentaje}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            />
                        )}
                    </SurfaceCard>
                </div>

                {/* Columna Derecha: Tareas Pendientes, Rezagados y Agenda Curricular */}
                <div className="lg:col-span-5 space-y-6">
                    <PendientesResumenCard
                        revisionScopeLabel="Revisiones de carrera"
                        pendientesRevision={pendientesRevision}
                        misPendientes={misPendientes}
                        misMateriasCount={misMateriasCount}
                        isLoading={isLoading}
                        onAbrirPea={handleAbrirRevision}
                        onVerRevisiones={() => setFilterTab('pendientes')}
                        onVerMisMaterias={() => setFilterTab('mis_materias')}
                    />

                    {/* Tarjeta Minimalista de Rezagados (Exclusiva para Administrador del Sistema) */}
                    {isAdmin && docentesRezagados.length > 0 && (
                        <SurfaceCard padding="lg" className="space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                                    Docentes Rezagados
                                </h2>
                                <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                                    {docentesRezagados.length} pendientes
                                </span>
                            </div>

                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                Tienen borradores pendientes o asignaturas sin iniciar en el período activo.
                            </p>

                            <button
                                type="button"
                                onClick={() => setIsRecordatorioOpen(true)}
                                className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer text-center"
                            >
                                Notificar a los {docentesRezagados.length} Docentes
                            </button>
                        </SurfaceCard>
                    )}

                    <PortfolioPendientesWidget />

                    {/* Widget de Agenda Curricular Institucional */}
                    <DocenteAgendaWidget />
                </div>
            </div>

            {/* Modales */}
            {observacionPea && (
                <ObservacionesDisciplinarModal
                    isOpen={!!observacionPea}
                    onClose={() => setObservacionPea(null)}
                    asignatura={observacionPea.nombre_asignatura}
                    docente={observacionPea.nombre_docente_elaborador || 'Docente Responsable'}
                    onObservacionGuardada={(obs, seccion) => {
                        handleObservacionGuardada(obs, seccion);
                    }}
                />
            )}

            {isAdmin && (
                <RecordatorioDocentesModal
                    isOpen={isRecordatorioOpen}
                    onClose={() => setIsRecordatorioOpen(false)}
                    tituloContexto={`Recordatorio a Docentes de ${nombreCarreraActiva}`}
                    docentes={docentesRezagados}
                />
            )}

            {auditoriaPea && (
                <AuditoriaCacesModal
                    isOpen={!!auditoriaPea}
                    onClose={() => setAuditoriaPea(null)}
                    asignatura={auditoriaPea.nombre_asignatura}
                    carrera={auditoriaPea.nombre_carrera}
                    horasTotales={auditoriaPea.total_horas_asignatura}
                    horasDocencia={Math.round(auditoriaPea.total_horas_asignatura * 0.4)}
                    horasPracticas={Math.round(auditoriaPea.total_horas_asignatura * 0.2)}
                    horasAutonomo={Math.round(auditoriaPea.total_horas_asignatura * 0.4)}
                    cumpleCaces={true}
                    tieneAvalCarrera={auditoriaPea.firma_coord}
                    tieneAvalAcademica={auditoriaPea.firma_acad}
                    tieneFirmaRectorado={auditoriaPea.firma_vicerrector}
                />
            )}
        </div>
    );
};

export default CoordCarreraDashboard;
