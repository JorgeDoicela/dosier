import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import {
    documentPortfolioService,
    type PortfolioTrayItem,
    type SupervisionExpediente,
    type TemplateCatalogItem,
} from '../../../services/documentPortfolioService';
import { useAuth } from '../../../api/AuthContext';
import { useNotifications } from '../../../api/NotificationsContext';
import { usePeriodosAcademicos } from '../../../hooks/usePeriodosAcademicos';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { PeriodoSelect } from '../../../components/Common/PeriodoSelect';
import { BatchDownloadBar } from '../../../components/Common/BatchDownloadBar';
import { useBatchSelection } from '../../../hooks/useBatchSelection';
import { cleanTemplateTitle } from '../Expediente/expedienteUtils';
import {
    isPeaAprobadoParaRol,
    isPeaPendienteParaRol,
    type PeaRoleContext,
} from '../utils/peaStatusWorkflow';
import { SemesterSectionList } from './SemesterSectionGroup';
import {
    extractSemesterOptions,
    groupItemsBySemester,
    matchesSemesterFilter,
} from '../utils/semesterGrouping';

type FlowFilter = 'por_revisar' | 'observados' | 'aprobados' | 'todos';
type TrayViewMode = 'expedientes' | 'documentos';

const isDocObserved = (state: string): boolean => {
    return (state || '').trim().toLowerCase() === 'observado';
};

const getDocStateVisual = (state: string) => {
    const s = (state || '').toLowerCase();
    if (s === 'aprobado' || s === 'publicado') {
        return { label: 'Aprobado', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' };
    }
    if (s === 'observado') {
        return { label: 'Observado', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' };
    }
    if (s === 'revisadocoord') {
        return { label: 'Aval de carrera', dot: 'bg-[#0070f3]', text: 'text-[#0070f3] dark:text-blue-400' };
    }
    if (s === 'revisadoacad') {
        return { label: 'Aval académico', dot: 'bg-[#0070f3]', text: 'text-[#0070f3] dark:text-blue-400' };
    }
    if (s === 'enrevision' || s === 'corregido') {
        return {
            label: s === 'corregido' ? 'Corregido' : 'En revisión',
            dot: 'bg-[#0070f3]',
            text: 'text-[#0070f3] dark:text-blue-400',
        };
    }
    return { label: 'Borrador', dot: 'bg-slate-400', text: 'text-slate-500 dark:text-zinc-400' };
};

export const SupervisionExpedientesTray: React.FC = () => {
    const navigate = useNavigate();
    const { showToast } = useNotifications();
    const { activeRole, isAdmin, isVicerrector, isCoordAcad, isCoordCarrera } = useAuth();
    const { periodos, periodoActivo } = usePeriodosAcademicos();

    const roleContext: PeaRoleContext = useMemo(() => {
        if (activeRole === 'dosier_admin') return 'dosier_admin';
        if (activeRole === 'dosier_vicerrector') return 'dosier_vicerrector';
        if (activeRole === 'dosier_coord_acad') return 'dosier_coord_acad';
        if (activeRole === 'dosier_coord_carrera') return 'dosier_coord_carrera';
        if (isAdmin) return 'dosier_admin';
        if (isVicerrector) return 'dosier_vicerrector';
        if (isCoordAcad) return 'dosier_coord_acad';
        if (isCoordCarrera) return 'dosier_coord_carrera';
        return 'dosier_admin';
    }, [activeRole, isAdmin, isVicerrector, isCoordAcad, isCoordCarrera]);

    const puedeFiltrarCarreras = isAdmin || isVicerrector || isCoordAcad;

    const [expedientes, setExpedientes] = useState<SupervisionExpediente[]>([]);
    const [templates, setTemplates] = useState<TemplateCatalogItem[]>([]);
    const [loading, setLoading] = useState(true);

    const [selectedPeriodo, setSelectedPeriodo] = useState<string>('');
    const [selectedCarrera, setSelectedCarrera] = useState<string>('todas');
    const [selectedTemplate, setSelectedTemplate] = useState<string>('');
    const [selectedSemester, setSelectedSemester] = useState<string>('todos');
    const [selectedModalidad, setSelectedModalidad] = useState<string>('todas');
    const [search, setSearch] = useState<string>('');
    const [flowFilter, setFlowFilter] = useState<FlowFilter>('por_revisar');
    const [viewMode, setViewMode] = useState<TrayViewMode>('expedientes');

    useEffect(() => {
        if (!selectedPeriodo && periodoActivo?.id_periodo) {
            setSelectedPeriodo(periodoActivo.id_periodo);
        }
    }, [periodoActivo, selectedPeriodo]);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [tpls, exps] = await Promise.all([
                documentPortfolioService.getTemplateCatalog('ASIGNATURA').catch(() => []),
                documentPortfolioService.getSupervisionExpedientes({
                    idPeriodo: selectedPeriodo || undefined,
                    templateCode: selectedTemplate || undefined,
                }),
            ]);
            setTemplates(tpls);
            setExpedientes(exps);
        } catch {
            showToast({
                title: 'Error al consultar expedientes',
                body: 'No se pudo cargar la bandeja unificada de revisión curricular.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    }, [selectedPeriodo, selectedTemplate, showToast]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    useEffect(() => {
        const handleRefresh = () => {
            loadData();
        };
        window.addEventListener('dosier-projects-changed', handleRefresh);
        return () => window.removeEventListener('dosier-projects-changed', handleRefresh);
    }, [loadData]);

    const carrerasDisponibles = useMemo(() => {
        const map = new Map<number, string>();
        for (const e of expedientes) {
            if (e.id_carrera && e.nombre_carrera) {
                map.set(e.id_carrera, e.nombre_carrera);
            }
        }
        return Array.from(map.entries())
            .map(([id, nombre]) => ({ id, nombre }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    }, [expedientes]);

    const semesterOptions = useMemo(
        () => extractSemesterOptions(expedientes, (e) => ({ raw: e.nivel })),
        [expedientes]
    );

    const modalidades = useMemo(() => {
        const set = new Set<string>();
        for (const e of expedientes) {
            if (e.modalidad?.trim()) set.add(e.modalidad.trim());
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }, [expedientes]);

    const getRoleStats = useCallback(
        (exp: SupervisionExpediente) => {
            let pendientesRol = 0;
            let aprobadosRol = 0;
            let observados = 0;
            for (const doc of exp.documentos) {
                if (isPeaPendienteParaRol(doc.workflow_state, roleContext)) pendientesRol++;
                if (isPeaAprobadoParaRol(doc.workflow_state, roleContext)) aprobadosRol++;
                if (isDocObserved(doc.workflow_state)) observados++;
            }
            return { pendientesRol, aprobadosRol, observados };
        },
        [roleContext]
    );

    const getExpedienteStatusMeta = useCallback(
        (exp: SupervisionExpediente) => {
            const { pendientesRol, aprobadosRol, observados } = getRoleStats(exp);
            if (pendientesRol > 0) {
                return {
                    label: `${pendientesRol} por revisar`,
                    dot: 'bg-[#0070f3]',
                    text: 'text-[#0070f3] dark:text-blue-400',
                };
            }
            if (observados > 0) {
                return {
                    label: `${observados} ${observados === 1 ? 'observado' : 'observados'}`,
                    dot: 'bg-amber-500',
                    text: 'text-amber-700 dark:text-amber-400',
                };
            }
            if (aprobadosRol > 0 && aprobadosRol >= exp.total_documentos) {
                return {
                    label: `Aprobado · ${aprobadosRol}/${exp.total_plantillas_requeridas}`,
                    dot: 'bg-emerald-500',
                    text: 'text-emerald-700 dark:text-emerald-400',
                };
            }
            return {
                label: `En progreso · ${aprobadosRol}/${exp.total_plantillas_requeridas}`,
                dot: 'bg-slate-400',
                text: 'text-slate-600 dark:text-zinc-300',
            };
        },
        [getRoleStats]
    );

    // Filtro base (búsqueda, carrera, semestre, modalidad) antes del filtro de flujo por rol
    const baseFilteredExpedientes = useMemo(() => {
        const q = search.trim().toLowerCase();
        return expedientes.filter((exp) => {
            if (selectedCarrera !== 'todas' && String(exp.id_carrera) !== selectedCarrera) return false;
            if (!matchesSemesterFilter(selectedSemester, exp.nivel)) return false;
            if (selectedModalidad !== 'todas' && (exp.modalidad || '').trim() !== selectedModalidad) {
                return false;
            }
            if (!q) return true;
            const hayMatchExp = [
                exp.nombre_asignatura,
                exp.codigo_asignatura,
                exp.nombre_carrera,
                exp.nombre_docente,
                exp.nivel,
                exp.modalidad,
            ]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q));
            if (hayMatchExp) return true;
            return exp.documentos.some((d) =>
                [d.template_name, d.template_code, d.title, d.nombre_docente]
                    .filter(Boolean)
                    .some((v) => String(v).toLowerCase().includes(q))
            );
        });
    }, [expedientes, search, selectedCarrera, selectedSemester, selectedModalidad]);

    const counts = useMemo(() => {
        let porRevisar = 0;
        let observados = 0;
        let aprobados = 0;
        for (const exp of baseFilteredExpedientes) {
            const stats = getRoleStats(exp);
            if (stats.pendientesRol > 0) porRevisar++;
            if (stats.observados > 0) observados++;
            if (stats.aprobadosRol > 0 && stats.pendientesRol === 0 && stats.observados === 0) aprobados++;
        }
        return {
            por_revisar: porRevisar,
            observados,
            aprobados,
            todos: baseFilteredExpedientes.length,
        };
    }, [baseFilteredExpedientes, getRoleStats]);

    const visibleExpedientes = useMemo(() => {
        return baseFilteredExpedientes.filter((exp) => {
            const stats = getRoleStats(exp);
            if (flowFilter === 'por_revisar') return stats.pendientesRol > 0;
            if (flowFilter === 'observados') return stats.observados > 0;
            if (flowFilter === 'aprobados') {
                return stats.aprobadosRol > 0 && stats.pendientesRol === 0 && stats.observados === 0;
            }
            return true;
        });
    }, [baseFilteredExpedientes, flowFilter, getRoleStats]);

    const groupedBySemester = useMemo(
        () => groupItemsBySemester(visibleExpedientes, (e) => ({ raw: e.nivel })),
        [visibleExpedientes]
    );

    const flatDocuments = useMemo<PortfolioTrayItem[]>(() => {
        const docs: PortfolioTrayItem[] = [];
        for (const exp of baseFilteredExpedientes) {
            for (const doc of exp.documentos) {
                if (flowFilter === 'por_revisar' && !isPeaPendienteParaRol(doc.workflow_state, roleContext)) continue;
                if (flowFilter === 'observados' && !isDocObserved(doc.workflow_state)) continue;
                if (flowFilter === 'aprobados' && !isPeaAprobadoParaRol(doc.workflow_state, roleContext)) continue;
                docs.push(doc);
            }
        }
        return docs.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    }, [baseFilteredExpedientes, flowFilter, roleContext]);

    const batchUuids = useMemo(() => {
        const uuids: string[] = [];
        for (const doc of flatDocuments) {
            if (doc.uuid) uuids.push(doc.uuid);
        }
        return uuids;
    }, [flatDocuments]);

    const batch = useBatchSelection({
        visibleUuids: batchUuids,
        totalMatchingCount: batchUuids.length,
        filterKey: `${selectedPeriodo}|${selectedCarrera}|${selectedSemester}|${selectedModalidad}|${selectedTemplate}|${flowFilter}|${search}`
    });

    const openExpedienteRevision = (exp: SupervisionExpediente) => {
        navigate(`/documentacion/expediente/${exp.id_expediente}?mode=revision`);
    };

    const openDocumentRevision = (doc: PortfolioTrayItem) => {
        navigate(`/documentacion/revision/${doc.uuid}`);
    };

    const flowTabs: { id: FlowFilter; label: string; count: number }[] = [
        { id: 'por_revisar', label: 'Por revisar', count: counts.por_revisar },
        { id: 'observados', label: 'Observados', count: counts.observados },
        { id: 'aprobados', label: 'Aprobados', count: counts.aprobados },
        { id: 'todos', label: 'Todos', count: counts.todos },
    ];

    return (
        <div className="space-y-6">
            {/* Barra de filtros homologada con GeistSelect y PeriodoSelect (fondos 100% sólidos) */}
            <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
                <div className="relative flex-1 min-w-[220px]">
                    <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar por asignatura, código institucional, docente, carrera o documento..."
                        className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:border-[#0070f3]"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {templates.length > 0 && (
                        <div className="w-44 sm:w-48">
                            <GeistSelect
                                value={selectedTemplate}
                                onChange={(val) => setSelectedTemplate(String(val))}
                                options={[
                                    { value: '', label: 'Todos los documentos' },
                                    ...templates.map((t) => ({
                                        value: t.code,
                                        label: cleanTemplateTitle(t.name),
                                    })),
                                ]}
                                placeholder="Documento..."
                            />
                        </div>
                    )}

                    {puedeFiltrarCarreras && carrerasDisponibles.length > 1 && (
                        <div className="w-44 sm:w-48">
                            <GeistSelect
                                value={selectedCarrera}
                                onChange={(val) => setSelectedCarrera(String(val))}
                                options={[
                                    { value: 'todas', label: 'Todas las Carreras' },
                                    ...carrerasDisponibles.map((c) => ({
                                        value: String(c.id),
                                        label: c.nombre,
                                    })),
                                ]}
                                placeholder="Carrera..."
                            />
                        </div>
                    )}

                    {semesterOptions.length > 0 && (
                        <div className="w-40 sm:w-44">
                            <GeistSelect
                                value={selectedSemester}
                                onChange={(val) => setSelectedSemester(String(val))}
                                options={[
                                    { value: 'todos', label: 'Todos los Semestres' },
                                    ...semesterOptions.map((opt) => ({
                                        value: opt.value,
                                        label: opt.label,
                                    })),
                                ]}
                                placeholder="Semestre..."
                            />
                        </div>
                    )}

                    {modalidades.length > 0 && (
                        <div className="w-40 sm:w-44">
                            <GeistSelect
                                value={selectedModalidad}
                                onChange={(val) => setSelectedModalidad(String(val))}
                                options={[
                                    { value: 'todas', label: 'Todas las Modalidades' },
                                    ...modalidades.map((m) => ({ value: m, label: m })),
                                ]}
                                placeholder="Modalidad..."
                            />
                        </div>
                    )}

                    {periodos.length > 0 && (
                        <div className="w-52 sm:w-56">
                            <PeriodoSelect
                                value={selectedPeriodo}
                                onChange={setSelectedPeriodo}
                                periodos={periodos}
                                includeAllOption
                                allOptionLabel="Todos los Períodos"
                                allOptionValue=""
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* Riel plano de flujo + selector sobrio Por asignatura / Por documento */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-zinc-800">
                <nav
                    className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar"
                    aria-label="Estados de revisión curricular"
                >
                    {flowTabs.map((tab) => {
                        const active = flowFilter === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFlowFilter(tab.id)}
                                className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
                                    active
                                        ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                                    {tab.count}
                                </span>
                            </button>
                        );
                    })}
                </nav>

                <div className="flex items-center gap-1 pb-2">
                    <button
                        type="button"
                        onClick={() => setViewMode('expedientes')}
                        className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                            viewMode === 'expedientes'
                                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 font-medium'
                        }`}
                    >
                        Por asignatura
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMode('documentos')}
                        className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                            viewMode === 'documentos'
                                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 font-medium'
                        }`}
                    >
                        Por documento
                    </button>
                </div>
            </div>

            {!loading && batchUuids.length > 0 && (
                <BatchDownloadBar
                    totalMatchingCount={batchUuids.length}
                    effectiveCount={batch.effectiveCount}
                    allMatchingFilter={batch.allMatchingFilter}
                    selectedUuids={batch.selectedUuidList}
                    resolvedFilterUuids={batchUuids}
                    isAllVisibleSelected={batch.isAllVisibleSelected}
                    onToggleAllVisible={batch.toggleAllVisible}
                    onSelectAllMatching={batch.selectAllMatching}
                    onClearSelection={batch.clearSelection}
                    filterPayload={{
                        id_periodo: selectedPeriodo || null,
                        id_carrera: selectedCarrera !== 'todas' ? Number(selectedCarrera) : null,
                        modalidad: selectedModalidad !== 'todas' ? selectedModalidad : null,
                        search: search.trim() || null,
                        template_code: selectedTemplate || null
                    }}
                />
            )}

            {/* Contenido */}
            {loading ? (
                <div className="py-16 text-center text-xs text-slate-500 dark:text-zinc-400">
                    Cargando expedientes de revisión curricular...
                </div>
            ) : viewMode === 'expedientes' ? (
                visibleExpedientes.length === 0 ? (
                    <div className="py-14 text-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 space-y-1.5">
                        <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                            Sin expedientes en esta vista
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {flowFilter === 'por_revisar'
                                ? 'No hay asignaturas con documentos pendientes de revisión para su rol en los filtros seleccionados.'
                                : 'Ajusta el período, el tipo de documento o el estado para consultar otros expedientes.'}
                        </p>
                    </div>
                ) : (
                    <SemesterSectionList
                        groups={groupedBySemester}
                        renderGroupContent={(items) => (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {items.map((exp) => {
                                    const statusMeta = getExpedienteStatusMeta(exp);
                                    const metaParts = [
                                        exp.codigo_asignatura,
                                        exp.nivel,
                                        exp.modalidad,
                                    ].filter(Boolean);

                                    return (
                                        <div
                                            key={exp.id_expediente}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => openExpedienteRevision(exp)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    openExpedienteRevision(exp);
                                                }
                                            }}
                                            className="group rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 hover:border-[#0070f3]/60 dark:hover:border-blue-500/60 transition-colors cursor-pointer flex flex-col justify-between gap-4"
                                        >
                                            <div className="space-y-2">
                                                <div className="flex items-start justify-between gap-3">
                                                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 leading-tight">
                                                        {[
                                                            exp.nombre_carrera,
                                                            exp.paralelo ? `Paralelo ${exp.paralelo}` : null,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ') || 'Asignatura'}
                                                    </span>
                                                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${statusMeta.text}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                                                        <span>{statusMeta.label}</span>
                                                    </span>
                                                </div>

                                                <div>
                                                    <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#0070f3] dark:group-hover:text-blue-400 transition-colors leading-snug">
                                                        {exp.nombre_asignatura || 'Asignatura sin nombre'}
                                                    </h3>
                                                    {exp.nombre_docente && (
                                                        <p className="text-xs text-slate-600 dark:text-zinc-300 mt-1">
                                                            {exp.nombre_docente}
                                                        </p>
                                                    )}
                                                    {metaParts.length > 0 && (
                                                        <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1.5 font-mono">
                                                            {metaParts.join(' · ')}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-1.5">
                                                {exp.documentos.slice(0, 3).map((doc) => {
                                                    const dv = getDocStateVisual(doc.workflow_state);
                                                    return (
                                                        <div
                                                            key={doc.uuid}
                                                            className="flex items-center justify-between gap-2 text-xs"
                                                        >
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <input
                                                                    type="checkbox"
                                                                    aria-label={`Seleccionar ${cleanTemplateTitle(doc.template_name)}`}
                                                                    checked={batch.isSelected(doc.uuid)}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    onChange={() => batch.toggleOne(doc.uuid)}
                                                                    className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3] shrink-0 cursor-pointer"
                                                                />
                                                                <span className="text-slate-600 dark:text-zinc-300 truncate">
                                                                    {cleanTemplateTitle(doc.template_name)}
                                                                </span>
                                                            </div>
                                                            <span className={`inline-flex items-center gap-1.5 shrink-0 font-medium ${dv.text}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${dv.dot}`} />
                                                                <span>{dv.label}</span>
                                                            </span>
                                                        </div>
                                                    );
                                                })}
                                                {exp.documentos.length > 3 && (
                                                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                                                        +{exp.documentos.length - 3} instrumento(s) adicional(es)
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    />
                )
            ) : flatDocuments.length === 0 ? (
                <div className="py-14 text-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 space-y-1.5">
                    <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                        Sin documentos en esta vista
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                        No existen documentos que coincidan con el filtro seleccionado.
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                <th className="py-2.5 px-4">Documento</th>
                                <th className="py-2.5 px-4">Asignatura</th>
                                <th className="py-2.5 px-4">Docente</th>
                                <th className="py-2.5 px-4">Estado</th>
                                <th className="py-2.5 px-4 text-right">Firmas</th>
                                <th className="py-2.5 px-4 text-right">Acción</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                            {flatDocuments.map((doc) => {
                                const dv = getDocStateVisual(doc.workflow_state);
                                return (
                                    <tr
                                        key={doc.uuid}
                                        className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors"
                                    >
                                        <td className="py-3 px-4">
                                            <div className="font-semibold text-slate-900 dark:text-zinc-100">
                                                {cleanTemplateTitle(doc.template_name)}
                                            </div>
                                            {doc.nombre_carrera && (
                                                <div className="text-[11px] text-slate-400 dark:text-zinc-500">
                                                    {doc.nombre_carrera}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-slate-700 dark:text-zinc-200">
                                            <div className="font-medium">{doc.nombre_asignatura || doc.title || '—'}</div>
                                            {doc.nivel && (
                                                <div className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                                                    {doc.nivel}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-slate-600 dark:text-zinc-300">
                                            {doc.nombre_docente || '—'}
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className={`inline-flex items-center gap-1.5 font-medium ${dv.text}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${dv.dot}`} />
                                                <span>{dv.label}</span>
                                            </span>
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                                            {doc.firmas_completadas}/{doc.firmas_requeridas}
                                        </td>
                                        <td className="py-3 px-4 text-right">
                                            <button
                                                type="button"
                                                onClick={() => openDocumentRevision(doc)}
                                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer"
                                            >
                                                Revisar
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};
