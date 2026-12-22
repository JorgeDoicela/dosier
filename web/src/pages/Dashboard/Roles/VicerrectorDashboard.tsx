import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../api/AuthContext';
import { useNotifications } from '../../../api/NotificationsContext';
import {
    getBandejaPeas,
    descargarDossierInstitucionalPdf,
    type PeaBandejaItemDto
} from '../../../services/peaService';
import { LegalizacionFirmaModal } from './Modals/LegalizacionFirmaModal';
import { AuditoriaCacesModal } from './Modals/AuditoriaCacesModal';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { PeriodoSelect } from '../../../components/Common/PeriodoSelect';
import { PageHeader } from '../../../components/Common/PageHeader';
import { BatchDownloadBar } from '../../../components/Common/BatchDownloadBar';
import { useBatchSelection } from '../../../hooks/useBatchSelection';
import { usePeriodosAcademicos } from '../../../hooks/usePeriodosAcademicos';
import { useRealtimeSync } from '../../../hooks/useRealtimeSync';
import { 
    formatModalidad,
    isPeaPendienteParaRol,
    getPeaMetricsForRole,
    getPeaStatusDescriptor
} from '../../Curriculum/utils/peaStatusWorkflow';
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
import {
    Clock,
    FileCheck2,
    GraduationCap,
    QrCode,
    Search,
    Shield,
    ShieldCheck,
    UserCheck,
    Eye,
    ChevronRight,
    Loader2,
    Building2
} from 'lucide-react';

const SYNC_EVENTS = ['dosier-projects-changed'];

export const VicerrectorDashboard: React.FC = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { addToast } = useNotifications();

    const { periodos, periodoActivo, loading: loadingPeriodos } = usePeriodosAcademicos();
    const [peas, setPeas] = useState<PeaBandejaItemDto[]>([]);
    const [selectedPeriodo, setSelectedPeriodo] = useState<string>('');
    const [search, setSearch] = useState<string>('');
    const [filterCarrera, setFilterCarrera] = useState<string>('todas');
    const [filterSemestre, setFilterSemestre] = useState<string>('todos');
    const [filterModalidad, setFilterModalidad] = useState<string>('todas');
    const [filterEstado, setFilterEstado] = useState<string>('todos');
    const [loading, setLoading] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);
    const [downloadingDossier, setDownloadingDossier] = useState<boolean>(false);

    // Modales
    const [firmaModalPea, setFirmaModalPea] = useState<PeaBandejaItemDto | null>(null);
    const [isFirmaMasivaOpen, setIsFirmaMasivaOpen] = useState<boolean>(false);
    const [auditoriaPea, setAuditoriaPea] = useState<PeaBandejaItemDto | null>(null);

    useEffect(() => {
        if (!selectedPeriodo && periodoActivo?.id_periodo) {
            setSelectedPeriodo(periodoActivo.id_periodo);
        }
    }, [periodoActivo, selectedPeriodo]);

    const cargarDatos = useCallback(async (periodoId?: string) => {
        const targetPeriodo = periodoId ?? selectedPeriodo;
        if (!targetPeriodo) return;
        setLoading(true);
        try {
            const data = await getBandejaPeas({
                idPeriodo: targetPeriodo
            });
            setPeas(data);
        } catch (err) {
            console.error('[DOSIER Vicerrector] Error al cargar PEAs:', err);
            addToast('Error de Carga', 'No se pudieron consultar los PEAs institucionales del período.', 'error');
        } finally {
            setLoading(false);
        }
    }, [selectedPeriodo, addToast]);

    useEffect(() => {
        if (selectedPeriodo) {
            cargarDatos(selectedPeriodo);
        } else if (!loadingPeriodos) {
            setLoading(false);
        }
    }, [selectedPeriodo, loadingPeriodos, cargarDatos]);

    // Sincronización continua en tiempo real (SignalR, foco de pestaña y heartbeat pasivo)
    const silentSync = useCallback(() => {
        if (selectedPeriodo) {
            getBandejaPeas({ idPeriodo: selectedPeriodo }).then(setPeas).catch(() => {});
        } else {
            cargarDatos();
        }
    }, [selectedPeriodo, cargarDatos]);

    useRealtimeSync({
        onSync: silentSync,
        events: SYNC_EVENTS
    });

    const handlePeriodoChange = async (val: string | number) => {
        const idStr = String(val);
        setSelectedPeriodo(idStr);
        setRefreshing(true);
        try {
            const data = await getBandejaPeas({
                idPeriodo: idStr
            });
            setPeas(data);
        } catch (err) {
            console.error('[DOSIER Vicerrector] Error al cambiar período:', err);
        } finally {
            setRefreshing(false);
        }
    };

    // Carreras únicas encontradas en la lista real de la base de datos
    const carrerasDisponibles = useMemo(() => {
        const unique = new Set<string>();
        peas.forEach(p => {
            if (p.nombre_carrera) unique.add(p.nombre_carrera);
        });
        return Array.from(unique).sort((a, b) => a.localeCompare(b));
    }, [peas]);

    const semestresDisponibles = useMemo(
        () => extractSemesterOptions(peas, p => ({ raw: p.semestre_nivel })),
        [peas]
    );

    useEffect(() => {
        if (filterSemestre !== 'todos' && !semestresDisponibles.some(s => s.value === filterSemestre)) {
            setFilterSemestre('todos');
        }
    }, [semestresDisponibles, filterSemestre]);

    const modalidadesDisponibles = useMemo(() => {
        const unique = new Set<string>();
        peas.forEach(p => {
            const mod = formatModalidad(p.modalidad);
            if (mod) unique.add(mod);
        });
        return Array.from(unique).sort((a, b) => a.localeCompare(b));
    }, [peas]);

    useEffect(() => {
        if (filterModalidad !== 'todas' && !modalidadesDisponibles.includes(filterModalidad)) {
            setFilterModalidad('todas');
        }
    }, [modalidadesDisponibles, filterModalidad]);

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

    // Métricas centralizadas para Vicerrectorado
    const metrics = useMemo(() => {
        return getPeaMetricsForRole(peas, 'dosier_vicerrector');
    }, [peas]);

    const peasListosParaFirma = useMemo(() => {
        return peas.filter(p => isPeaPendienteParaRol(p.estado, 'dosier_vicerrector'));
    }, [peas]);

    // Filtrado en vivo según reglas de negocio centralizadas
    const peasFiltrados = useMemo(() => {
        const filtrados = peas.filter(p => {
            const matchesCarrera = filterCarrera === 'todas' || p.nombre_carrera === filterCarrera;
            const matchesSemestre = matchesSemesterFilter(filterSemestre, p.semestre_nivel);
            const matchesModalidad = filterModalidad === 'todas' ||
                formatModalidad(p.modalidad).toLowerCase() === filterModalidad.toLowerCase();
            const query = search.trim().toLowerCase();
            const semInfo = normalizeSemesterInfo(p.semestre_nivel);
            const matchesSearch = !query ||
                (p.nombre_asignatura && p.nombre_asignatura.toLowerCase().includes(query)) ||
                (p.codigo_asignatura && p.codigo_asignatura.toLowerCase().includes(query)) ||
                (p.nombre_docente_elaborador && p.nombre_docente_elaborador.toLowerCase().includes(query)) ||
                (p.nombre_carrera && p.nombre_carrera.toLowerCase().includes(query)) ||
                (p.semestre_nivel && p.semestre_nivel.toLowerCase().includes(query)) ||
                semInfo.label.toLowerCase().includes(query);

            const matchesEstado =
                filterEstado === 'todos' ? true :
                filterEstado === 'listos' ? isPeaPendienteParaRol(p.estado, 'dosier_vicerrector') :
                filterEstado === 'legalizados' ? isPeaAprobadoParaRol(p.estado, 'dosier_vicerrector') :
                filterEstado === 'proceso' ? (!isPeaAprobadoParaRol(p.estado, 'dosier_vicerrector') && !isPeaPendienteParaRol(p.estado, 'dosier_vicerrector')) : true;

            return matchesCarrera && matchesSemestre && matchesModalidad && matchesSearch && matchesEstado;
        });

        return sortSubjectsByRecentOpen(filtrados);
    }, [peas, filterCarrera, filterSemestre, filterModalidad, search, filterEstado, recentsVersion]);

    const batch = useBatchSelection({
        visibleUuids: useMemo(() => peasFiltrados.map(p => p.uuid).filter(Boolean), [peasFiltrados]),
        totalMatchingCount: peasFiltrados.length,
        filterKey: `${selectedPeriodo}|${filterCarrera}|${filterSemestre}|${filterModalidad}|${filterEstado}|${search}`
    });

    const peasPorSemestre = useMemo(
        () => groupItemsBySemester(peasFiltrados, p => ({ raw: p.semestre_nivel })),
        [peasFiltrados]
    );

    const handleFirmadoExitoso = () => {
        cargarDatos(selectedPeriodo);
    };

    const handleDescargarDossier = async () => {
        if (!selectedPeriodo || downloadingDossier) return;
        setDownloadingDossier(true);
        try {
            const carreraSeleccionadaObj =
                filterCarrera !== 'todas'
                    ? peas.find(p => p.nombre_carrera === filterCarrera)
                    : undefined;

            const { blob, filename } = await descargarDossierInstitucionalPdf({
                idPeriodo: selectedPeriodo,
                idCarrera: carreraSeleccionadaObj?.id_carrera
            });

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);

            addToast(
                'Dossier descargado',
                `Se compiló y descargó ${filename}.`,
                'success'
            );
        } catch (err: unknown) {
            let message = 'No existen PEAs aprobados en el período seleccionado o no se pudo compilar el dossier.';
            const respData = (err as { response?: { data?: unknown } })?.response?.data;
            if (respData instanceof Blob) {
                try {
                    const text = await respData.text();
                    const parsed = JSON.parse(text) as { error?: string; message?: string };
                    if (parsed.error || parsed.message) {
                        message = parsed.error || parsed.message || message;
                    }
                } catch {
                    // Mantener mensaje por defecto si el blob no es JSON
                }
            } else if (respData && typeof respData === 'object') {
                const parsed = respData as { error?: string; message?: string };
                if (parsed.error || parsed.message) {
                    message = parsed.error || parsed.message || message;
                }
            }
            addToast('No se pudo generar el dossier', message, 'warning');
        } finally {
            setDownloadingDossier(false);
        }
    };

    return (
        <div className="space-y-6">
            <PageHeader
                title="Vicerrectorado Académico"
                description="Legalización institucional, firma digital oficial y archivo curricular."
                className="mb-0"
            >
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigate('/documentacion?tab=portafolio')}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                        Portafolio curricular
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/gestion-carrera')}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                        Gestionar carreras
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/gestion-carrera?tab=autoridades')}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                    >
                        Autoridades por período
                    </button>
                    <button
                        onClick={() => setIsFirmaMasivaOpen(true)}
                        disabled={peasListosParaFirma.length === 0}
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] active:bg-[#004ca3] transition-all shadow-xs disabled:opacity-40 cursor-pointer"
                    >
                        Firma Masiva ({peasListosParaFirma.length})
                    </button>
                    <button
                        type="button"
                        onClick={handleDescargarDossier}
                        disabled={!selectedPeriodo || downloadingDossier}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                        {downloadingDossier ? 'Compilando dossier...' : 'Descargar Dossier (PDF)'}
                    </button>
                </div>
            </PageHeader>

            {/* Barra de Filtros y Modo de Vista */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-3">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Cola de legalización y archivo oficial
                    </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {/* Selector de Período Oficial */}
                    <div className="w-60">
                        <PeriodoSelect
                            value={selectedPeriodo}
                            onChange={handlePeriodoChange}
                            periodos={periodos}
                            placeholder="Período..."
                        />
                    </div>

                    {/* Buscador */}
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                            type="text"
                            placeholder="Buscar asignatura, docente o carrera..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-md text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-zinc-400 w-52"
                        />
                    </div>

                    {/* Filtro de Carrera */}
                    {carrerasDisponibles.length > 1 && (
                        <div className="w-56">
                            <GeistSelect
                                value={filterCarrera}
                                onChange={val => setFilterCarrera(String(val))}
                                options={[
                                    { value: 'todas', label: 'Todas las Carreras' },
                                    ...carrerasDisponibles.map(c => ({ value: c, label: c }))
                                ]}
                                placeholder="Carrera..."
                            />
                        </div>
                    )}

                    {/* Filtro de Semestre */}
                    {semestresDisponibles.length > 0 && (
                        <div className="w-44">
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

                    {/* Filtro de Modalidad */}
                    {modalidadesDisponibles.length > 1 && (
                        <div className="w-44">
                            <GeistSelect
                                value={filterModalidad}
                                onChange={val => setFilterModalidad(String(val))}
                                options={[
                                    { value: 'todas', label: 'Todas las Modalidades' },
                                    ...modalidadesDisponibles.map(m => ({ value: m, label: m }))
                                ]}
                                placeholder="Modalidad..."
                            />
                        </div>
                    )}

                    {/* Filtro de Estado Legal */}
                    <div className="w-52">
                        <GeistSelect
                            value={filterEstado}
                            onChange={val => setFilterEstado(String(val))}
                            options={[
                                { value: 'todos', label: 'Todos los Estados' },
                                { value: 'listos', label: 'Listos para Firma' },
                                { value: 'legalizados', label: 'Legalizados (Aprobados)' },
                                { value: 'proceso', label: 'En Proceso Previo' }
                            ]}
                            placeholder="Estado Legal..."
                        />
                    </div>

                    {(search || filterCarrera !== 'todas' || filterSemestre !== 'todos' || filterModalidad !== 'todas' || filterEstado !== 'todos') && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setFilterCarrera('todas');
                                setFilterSemestre('todos');
                                setFilterModalidad('todas');
                                setFilterEstado('todos');
                            }}
                            className="text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                            title="Restablecer filtros"
                        >
                            Limpiar
                        </button>
                    )}
                </div>
            </div>

            {/* Barra de selección y descarga en lote */}
            {!loading && peasFiltrados.length > 0 && (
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
                        id_carrera: filterCarrera !== 'todas'
                            ? (peas.find(p => p.nombre_carrera === filterCarrera)?.id_carrera ?? null)
                            : null,
                        modalidad: filterModalidad !== 'todas' ? filterModalidad : null,
                        search: search.trim() || null
                    }}
                />
            )}

            {/* Contenido: Cuadros de Legalización */}
            {loading ? (
                <div className="py-16 flex flex-col items-center justify-center text-zinc-400 space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
                    <p className="text-xs">Consultando bandeja oficial de Vicerrectorado...</p>
                </div>
            ) : peasFiltrados.length === 0 ? (
                <div className="py-12 text-center text-zinc-500 text-xs">
                    No se encontraron instrumentos curriculares que coincidan con los filtros aplicados.
                </div>
            ) : (
                /* ── MODO CUADROS AGRUPADO POR SEMESTRE (LIMPIO Y PLANO) ── */
                <SemesterSectionList
                    groups={peasPorSemestre}
                    renderGroupContent={(groupPeas) => (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {groupPeas.map(p => {
                                const estaAprobado = p.estado === 'Aprobado' || p.estado === 'Publicado';
                                const listoParaFirma = p.estado === 'RevisadoAcad';

                                return (
                                    <div
                                        key={p.uuid}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => {
                                            recordRecentSubjectOpen({ uuid: p.uuid, id_pea: p.id_pea });
                                            navigate(`/documentacion/revision-tecnica/${p.uuid}`);
                                        }}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                recordRecentSubjectOpen({ uuid: p.uuid, id_pea: p.id_pea });
                                                navigate(`/documentacion/revision-tecnica/${p.uuid}`);
                                            }
                                        }}
                                        className="group rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 hover:border-[#0070f3] dark:hover:border-blue-500 hover:shadow-md transition-all flex flex-col justify-between space-y-4 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0070f3] focus:ring-offset-2 dark:focus:ring-offset-zinc-950 text-left"
                                    >
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <input
                                                        type="checkbox"
                                                        aria-label={`Seleccionar ${p.nombre_asignatura}`}
                                                        checked={batch.isSelected(p.uuid)}
                                                        onClick={e => e.stopPropagation()}
                                                        onChange={() => batch.toggleOne(p.uuid)}
                                                        className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3] shrink-0 cursor-pointer"
                                                    />
                                                    <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium truncate">
                                                        <span className="truncate">{p.nombre_carrera}</span>
                                                    </div>
                                                </div>
                                                {estaAprobado ? (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                                        <span>Legalizado</span>
                                                    </span>
                                                ) : listoParaFirma ? (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0070f3] dark:text-blue-400 shrink-0">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-[#0070f3] shrink-0" />
                                                        <span>Listo para firma</span>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shrink-0" />
                                                        <span>{getPeaStatusDescriptor(p.estado).label}</span>
                                                    </span>
                                                )}
                                            </div>

                                            {/* Título de la Asignatura */}
                                            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0070f3] dark:group-hover:text-blue-400 transition-colors leading-snug line-clamp-2">
                                                {p.nombre_asignatura}
                                            </h3>

                                            {/* Docente Elaborador */}
                                            <div className="text-xs text-zinc-600 dark:text-zinc-400 pt-0.5 truncate">
                                                {p.nombre_docente_elaborador || 'Docente de Asignatura'}
                                            </div>

                                            {/* Metadatos Curriculares: Nivel y Modalidad según BD */}
                                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 pt-0.5">
                                                {p.semestre_nivel && <span>{p.semestre_nivel}</span>}
                                                {p.semestre_nivel && <span className="text-zinc-300 dark:text-zinc-700">·</span>}
                                                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                                    {formatModalidad(p.modalidad)}
                                                </span>
                                            </div>

                                            {/* Cadena de Aprobaciones */}
                                            <div className="flex items-center gap-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 pt-1">
                                                <span className={p.firma_docente ? 'text-zinc-900 dark:text-zinc-100 font-medium' : 'text-zinc-400 line-through'}>
                                                    {p.firma_docente ? '✓ ' : '1. '}Doc
                                                </span>
                                                <span className="text-zinc-300 dark:text-zinc-700">/</span>
                                                <span className={p.firma_coord ? 'text-zinc-900 dark:text-zinc-100 font-medium' : 'text-zinc-400'}>
                                                    {p.firma_coord ? '✓ ' : '2. '}Carr
                                                </span>
                                                <span className="text-zinc-300 dark:text-zinc-700">/</span>
                                                <span className={p.firma_acad ? 'text-zinc-900 dark:text-zinc-100 font-medium' : 'text-zinc-400'}>
                                                    {p.firma_acad ? '✓ ' : '3. '}Acad
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                />
            )}

            {/* Modales */}
            {firmaModalPea && (
                <LegalizacionFirmaModal
                    isOpen={!!firmaModalPea}
                    onClose={() => setFirmaModalPea(null)}
                    idPea={firmaModalPea.id_pea}
                    uuidPea={firmaModalPea.uuid}
                    tituloDocumento={firmaModalPea.nombre_asignatura}
                    carrera={firmaModalPea.nombre_carrera}
                    esMasivo={false}
                    onFirmadoExitoso={handleFirmadoExitoso}
                />
            )}

            <LegalizacionFirmaModal
                isOpen={isFirmaMasivaOpen}
                onClose={() => setIsFirmaMasivaOpen(false)}
                tituloDocumento="Paquete Curricular Masivo"
                carrera={filterCarrera}
                esMasivo={true}
                cantidadPeas={peasListosParaFirma.length}
                onFirmadoExitoso={handleFirmadoExitoso}
            />

            {auditoriaPea && (
                <AuditoriaCacesModal
                    isOpen={!!auditoriaPea}
                    onClose={() => setAuditoriaPea(null)}
                    asignatura={auditoriaPea.nombre_asignatura}
                    carrera={auditoriaPea.nombre_carrera}
                    horasTotales={auditoriaPea.total_horas_asignatura}
                    horasDocencia={0}
                    horasPracticas={0}
                    horasAutonomo={0}
                    cumpleCaces={auditoriaPea.estado === 'Aprobado'}
                    tieneAvalCarrera={auditoriaPea.firma_coord}
                    tieneAvalAcademica={auditoriaPea.firma_acad}
                    tieneFirmaRectorado={auditoriaPea.firma_vicerrector}
                />
            )}
        </div>
    );
};
