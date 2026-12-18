// ══════════════════════════════════════════════════════════════════════════════
// DOSIER ARCHITECTURE NOTE: DIRECTRIZ DE EXTENSIBILIDAD DE TRABAJO (DECISIÓN DE DISEÑO)
// ══════════════════════════════════════════════════════════════════════════════
//
// 1. ESTABILIDAD DEL WORKSPACE CORE:
//    - Este componente (ProjectWorkspace) es un orquestador desacoplado ultraliviano.
//    - Lógica de estado delegada a Custom Hooks de Orquestación (useProjectCore, useProjectTeam,
//      usePreproposalState).
//    - Paneles extensos desacoplados en subcomponentes dedicados (PreproposalAdminView, PreproposalAuthorView).
//
// ══════════════════════════════════════════════════════════════════════════════

import React, { useEffect, useCallback, useRef } from 'react';
import { Shield, AlertTriangle } from 'lucide-react';
import { FullscreenLoader } from '../../../components/Common/FullscreenLoader';
import DocumentEditor from './Wizard/DocumentEditor';

// Hooks de Orquestación
import { useProjectCore } from './hooks/useProjectCore';
import { useProjectPreferences } from './hooks/useProjectPreferences';
import { recordRecentSubjectOpen } from '../../../utils/recentSubjectStorage';

// Subcomponentes Desacoplados
import WorkspaceHeader from './components/WorkspaceHeader';
import WorkspaceTitle from './components/WorkspaceTitle';
import CacesWorkflow from './components/CacesWorkflow';
import WorkspaceSidebar from './components/WorkspaceSidebar';

export const DocumentWorkspace: React.FC = () => {
    const core = useProjectCore();
    const {
        templateCode,
        user,
        isAdmin,
        navigate,
        urlPrefix,
        activeDocument,
        setActiveDocument,
        isSidebarCollapsed,
        currentProject,
        projectDocuments,
        isLoading,
        resolvedProjectUuid,
        subDocumentUuids,
        isUnauthorized,
        isNotFound,
        fetchProject,
        resolveDocumentInstance
    } = core;

    const { touchProject } = useProjectPreferences();

    useEffect(() => {
        if (currentProject?.uuid) {
            touchProject(
                currentProject.uuid,
                currentProject.titulo,
                currentProject.codigo_institucional || (currentProject as any).codigo
            );
            recordRecentSubjectOpen({
                uuid: currentProject.uuid,
                id_pea: (currentProject as any).id_pea || (currentProject as any).peaData?.id_pea,
                id_asignacion: (currentProject as any).id_asignacion || (currentProject as any).peaData?.id_asignacion
            });
        }
    }, [currentProject?.uuid, currentProject?.titulo, (currentProject as any)?.codigo_institucional, touchProject]);

    const editorUuid = activeDocument ? subDocumentUuids[activeDocument] : undefined;
    const preloadedData = React.useMemo(() => {
        const base: any = { Uuid: editorUuid };
        if (activeDocument && (activeDocument === 'PEA_OFICIAL' || currentProject?.peaData || currentProject?.nombre_asignatura || currentProject?.carrera)) {
            const pea = currentProject?.peaData || currentProject || {};
            const asigNombre = pea.nombre_asignatura || pea.nombreAsignatura || currentProject?.titulo || currentProject?.title || '';
            const carreraNombre = pea.nombre_carrera || pea.nombreCarrera || currentProject?.carrera || '';
            const perNombre = pea.nombre_periodo || pea.nombrePeriodo || pea.periodo || currentProject?.convocatoria || pea.id_periodo || pea.idPeriodo || '';
            const docNombre = pea.nombre_docente_elaborador || pea.nombreDocenteElaborador || currentProject?.directorProyecto || '';

            base.titulo = asigNombre;
            base.NombreAsignatura = asigNombre;
            base.nombre_asignatura = asigNombre;
            base.CodigoAsignatura = pea.codigo_asignatura || pea.codigoAsignatura || '';
            base.codigo_asignatura = pea.codigo_asignatura || pea.codigoAsignatura || '';
            base.CodigoCarrera = pea.codigo_carrera || pea.codigoCarrera || currentProject?.codigo_carrera || currentProject?.codigoCarrera || currentProject?.alias_carrera || currentProject?.aliasCarrera || (currentProject?.carrera ? currentProject.carrera.substring(0, 3).toUpperCase() : '');
            base.codigo_carrera = base.CodigoCarrera;
            base.Carrera = carreraNombre;
            base.carrera = carreraNombre;
            base.Periodo = perNombre;
            base.periodo = perNombre;
            base.NombrePeriodo = perNombre;
            base.nombre_periodo = perNombre;
            base.IdPeriodo = pea.id_periodo || pea.idPeriodo || '';
            base.id_periodo = base.IdPeriodo;
            base.Modalidad = pea.modalidad || 'Presencial';
            base.modalidad = pea.modalidad || 'Presencial';
            base.Nivel = pea.semestre_nivel || pea.semestreNivel || '';
            base.nivel = pea.semestre_nivel || pea.semestreNivel || '';
            base.UnidadOrganizacion = pea.unidad_organizacion || pea.unidadOrganizacion || '';
            base.unidad_organizacion = pea.unidad_organizacion || pea.unidadOrganizacion || '';
            base.TotalHorasAsignatura = pea.total_horas_asignatura ?? pea.totalHorasAsignatura ?? 0;
            base.total_horas_asignatura = pea.total_horas_asignatura ?? pea.totalHorasAsignatura ?? 0;
            base.Creditos = pea.creditos ?? 0;
            base.creditos = pea.creditos ?? 0;
            const rawTotH = Number(pea.total_horas_asignatura ?? pea.totalHorasAsignatura ?? 0);
            let rawCd = Number(pea.horas_contacto_docente ?? pea.horasContactoDocente ?? 0);
            let rawApe = Number(pea.horas_practico_experimental ?? pea.horasPracticoExperimental ?? 0);
            let rawTa = Number(pea.horas_autonomo ?? pea.horasAutonomo ?? 0);
            if (rawTotH > 0 && rawCd <= 0 && rawApe <= 0) {
                const third = Math.floor(rawTotH / 3);
                rawCd = third;
                rawApe = third;
                rawTa = rawTotH - rawCd - rawApe;
            } else if (rawTotH > 0 && rawCd + rawApe + rawTa !== rawTotH) {
                rawTa = Math.max(0, rawTotH - rawCd - rawApe);
            }
            base.HorasContactoDocente = rawCd;
            base.HorasPracticoExperimental = rawApe;
            base.HorasAutonomo = rawTa;
            base.DocenteElaborador = docNombre;
            base.docente = docNombre;
            base.ObjetivoAsignatura = pea.objetivo_asignatura || pea.objetivoAsignatura || '';
            base.MetodologiaEnsenanza = pea.metodologia_ensenanza || pea.metodologiaEnsenanza || '';
            base.RecursosDidacticos = pea.recursos_didacticos || pea.recursosDidacticos || '';
            base.EvaluacionAprendizaje = pea.evaluacion_aprendizaje || pea.evaluacionAprendizaje || '';
            base.Unidades = pea.unidades || pea.Unidades || [];
            const rawRdas = pea.resultados_aprendizaje || pea.resultadosAprendizaje || pea.ResultadosAprendizaje;

            // 1. Resolver Resultado de Aprendizaje de Carrera (Perfil de Egreso)
            let rdaCarreraStr = pea.rda_carrera || pea.rdaCarrera || pea.RdaCarrera || '';
            if (!rdaCarreraStr && Array.isArray(rawRdas)) {
                const rdaCarreraItem = rawRdas.find((r: any) => 
                    (r.tipo_rda || r.tipoRda || r.TipoRda || '').toLowerCase() === 'carrera' ||
                    (r.codigo_rda || r.codigoRda || r.CodigoRda) === 'RDA-EGRESO'
                );
                if (rdaCarreraItem) {
                    rdaCarreraStr = rdaCarreraItem.descripcion || rdaCarreraItem.Descripcion || rdaCarreraItem.descripcion_rda || '';
                }
            }
            base.RdaCarrera = rdaCarreraStr;
            base.rda_carrera = rdaCarreraStr;

            // 2. Resolver Resultados de Aprendizaje de Asignatura (excluyendo Carrera)
            if (typeof rawRdas === 'string') {
                base.ResultadosAprendizaje = rawRdas.replace(/(?:<strong\b[^>]*>|<b\b[^>]*>)?\s*rda\s*\d+\s*:?\s*(?:<\/strong>|<\/b>)?/gi, '');
            } else if (Array.isArray(rawRdas) && rawRdas.length > 0) {
                const subjectRdas = rawRdas.filter((r: any) => 
                    (r.tipo_rda || r.tipoRda || r.TipoRda || '').toLowerCase() !== 'carrera' &&
                    (r.codigo_rda || r.codigoRda || r.CodigoRda) !== 'RDA-EGRESO'
                );
                base.ResultadosAprendizaje = subjectRdas
                    .map((r: any) => {
                        const rawDesc = r.descripcion_rda || r.descripcionRda || r.descripcion || r.Descripcion || '';
                        const desc = rawDesc.replace(/^(?:<strong\b[^>]*>|<b\b[^>]*>)?\s*rda\s*\d+\s*:?\s*(?:<\/strong>|<\/b>)?/i, '').trim();
                        return `<p>${desc}</p>`;
                    })
                    .join('');
            } else {
                base.ResultadosAprendizaje = '';
            }
            base.resultados_aprendizaje = base.ResultadosAprendizaje;
            base.ActividadesPracticas = pea.actividades_practicas || pea.actividadesPracticas || pea.ActividadesPracticas || [];
            base.Bibliografias = pea.bibliografias || pea.Bibliografias || [];
            if (!base.BibliografiaBasica && !base.bibliografia_basica && Array.isArray(base.Bibliografias)) {
                const basica = (base.Bibliografias as any[])
                    .filter(b => (b.tipo_bibliografia || b.tipoBibliografia || b.TipoBibliografia || '').toLowerCase() === 'basica')
                    .map((b, idx) => `<p>${idx + 1}. ${b.cita_completa_apa || b.citaCompletaApa || b.titulo_libro || b.tituloLibro || ''}</p>`)
                    .join('');
                if (basica) base.BibliografiaBasica = basica;
            }
            if (!base.BibliografiaConsulta && !base.bibliografia_consulta && Array.isArray(base.Bibliografias)) {
                const consulta = (base.Bibliografias as any[])
                    .filter(b => (b.tipo_bibliografia || b.tipoBibliografia || b.TipoBibliografia || '').toLowerCase() === 'consulta')
                    .map((b, idx) => `<p>${idx + 1}. ${b.cita_completa_apa || b.citaCompletaApa || b.titulo_libro || b.tituloLibro || ''}</p>`)
                    .join('');
                if (consulta) base.BibliografiaConsulta = consulta;
            }
            base.IdCarrera = pea.id_carrera || pea.idCarrera || (currentProject as any)?.id_carrera;
            base.id_carrera = base.IdCarrera;
            base.IdMalla = pea.id_malla || pea.idMalla || (currentProject as any)?.id_malla;
            base.id_malla = base.IdMalla;
            base.IdAsignatura = pea.id_asignatura || pea.idAsignatura || (currentProject as any)?.id_asignatura;
            base.id_asignatura = base.IdAsignatura;

            const coordCarreraNombre = pea.nombre_coordinador_carrera || pea.nombreCoordinadorCarrera || '';
            const coordAcadNombre = pea.nombre_coordinador_academico || pea.nombreCoordinadorAcademico || '';
            const vicerrectorNombre = pea.nombre_vicerrector || pea.nombreVicerrector || '';

            base.CoordinadorCarrera = coordCarreraNombre;
            base.coordinador_carrera = coordCarreraNombre;
            base.CoordinadorAcademico = coordAcadNombre;
            base.coordinador_academico = coordAcadNombre;
            base.Vicerrector = vicerrectorNombre;
            base.vicerrector = vicerrectorNombre;

            const rawPrereqs = pea.prerrequisitos || pea.Prerrequisitos || [];
            base.Prerrequisitos = Array.isArray(rawPrereqs)
                ? rawPrereqs.map((p: any, idx: number) => {
                    const asigName = p.Asignatura || p.asignatura || p.NombreAsignatura || p.nombre_asignatura || p.nombreAsignatura || p.nombre || '';
                    const obsText = p.Observacion || p.observacion || p.Observaciones || p.observaciones || p.CondicionCurricular || p.condicion_curricular || p.condicion || '';
                    return {
                        id: p.id || p.uuid || `prereq_${p.id_prerequisito || idx}_${Date.now()}`,
                        Asignatura: asigName,
                        Observacion: obsText,
                        nombre_asignatura: asigName,
                        observaciones: obsText
                    };
                }).filter((p: any) => p.Asignatura.trim() !== '' || p.Observacion.trim() !== '')
                : [];
            base.Evaluaciones = pea.evaluaciones || pea.Evaluaciones || [];
            if (!base.FirmasResponsabilidad || typeof base.FirmasResponsabilidad !== 'object') {
                base.FirmasResponsabilidad = {
                    DocenteNombre: docNombre,
                    DocenteCargo: 'Docente',
                    CoordinadorNombre: coordCarreraNombre,
                    CoordinadorCargo: 'Coordinador de Carrera',
                    CoordinadorAcadNombre: coordAcadNombre,
                    CoordinadorAcadCargo: 'Coordinador Académico',
                    VicerrectorNombre: vicerrectorNombre,
                    VicerrectorCargo: 'Vicerrectorado'
                };
            } else {
                if (!base.FirmasResponsabilidad.DocenteNombre && docNombre) {
                    base.FirmasResponsabilidad.DocenteNombre = docNombre;
                }
                if (!base.FirmasResponsabilidad.CoordinadorNombre && coordCarreraNombre) {
                    base.FirmasResponsabilidad.CoordinadorNombre = coordCarreraNombre;
                }
                if (!base.FirmasResponsabilidad.CoordinadorAcadNombre && coordAcadNombre) {
                    base.FirmasResponsabilidad.CoordinadorAcadNombre = coordAcadNombre;
                }
                if (!base.FirmasResponsabilidad.VicerrectorNombre && vicerrectorNombre) {
                    base.FirmasResponsabilidad.VicerrectorNombre = vicerrectorNombre;
                }
            }
        }
        return base;
    }, [editorUuid, activeDocument, currentProject?.peaData, currentProject?.directorProyecto, currentProject?.titulo, currentProject?.title, currentProject?.carrera, currentProject?.convocatoria]);

    // ── Sincronización Silenciosa y Throttling Enterprise (10/10) ──
    const FOCUS_THROTTLE_MS = 15000; // Cooldown mínimo de 15s entre revalidaciones por foco/visibilidad
    const lastSyncTimestampRef = useRef<number>(0);
    const isSyncingRef = useRef<boolean>(false);

    // Contenedor mutable para evitar recrear listeners en cada render
    const syncCallbacksRef = useRef({
        fetchProject
    });

    useEffect(() => {
        syncCallbacksRef.current = {
            fetchProject
        };
    });

    const triggerSync = useCallback(async (_isSilent = true) => {
        if (isSyncingRef.current) return;
        isSyncingRef.current = true;
        lastSyncTimestampRef.current = Date.now();

        try {
            const { fetchProject: doFetchProject } = syncCallbacksRef.current;
            await Promise.allSettled([
                doFetchProject()
            ]);
        } finally {
            isSyncingRef.current = false;
        }
    }, []);

    // Carga inicial o cuando cambia el documento activo/uuid
    const lastSyncedDocRef = useRef<string | null>(null);
    const lastSyncedProjectUuidRef = useRef<string | null>(null);

    useEffect(() => {
        if (!resolvedProjectUuid) return;

        // Evitar re-sincronizaciones masivas de todo el proyecto si ya se sincronizó este documento y proyecto
        if (
            lastSyncedDocRef.current === activeDocument && 
            lastSyncedProjectUuidRef.current === resolvedProjectUuid
        ) {
            return;
        }

        lastSyncedDocRef.current = activeDocument;
        lastSyncedProjectUuidRef.current = resolvedProjectUuid;
        triggerSync(false);
    }, [resolvedProjectUuid, activeDocument, triggerSync]);

    // Registro atómico de listeners nativos (se suscribe una sola vez al montar)
    useEffect(() => {
        // Evento explícito de DOSIER (tras guardar, firmar o revertir) -> Inmediato sin cooldown
        const onCustomEvent = () => {
            triggerSync(true);
        };

        // Eventos del navegador (enfoque de ventana o cambio de pestaña) -> Throttled a 15s
        const onWindowFocusOrVisible = () => {
            if (document.visibilityState !== 'visible') return;
            const now = Date.now();
            if (now - lastSyncTimestampRef.current >= FOCUS_THROTTLE_MS) {
                triggerSync(true);
            }
        };

        window.addEventListener('dosier-projects-changed', onCustomEvent);
        window.addEventListener('focus', onWindowFocusOrVisible);
        document.addEventListener('visibilitychange', onWindowFocusOrVisible);

        return () => {
            window.removeEventListener('dosier-projects-changed', onCustomEvent);
            window.removeEventListener('focus', onWindowFocusOrVisible);
            document.removeEventListener('visibilitychange', onWindowFocusOrVisible);
        };
    }, [triggerSync]);

    // Polling en segundo plano cuando el proyecto está en un estado pendiente de revisión
    useEffect(() => {
        if (!currentProject?.status) return;

        const isPendingState = ['Enviado', 'Prepropuesta', 'Prepropuesta Rechazada', 'En Revisión', 'En Corrección'].includes(currentProject.status);
        if (!isPendingState) return;

        const intervalId = setInterval(() => {
            if (document.visibilityState === 'visible') {
                const now = Date.now();
                if (now - lastSyncTimestampRef.current >= FOCUS_THROTTLE_MS) {
                    triggerSync(true);
                }
            }
        }, 15000); // Polling suave cada 15s

        return () => clearInterval(intervalId);
    }, [currentProject?.status, triggerSync]);

    if (isLoading || !resolvedProjectUuid) {
        return <FullscreenLoader message="Cargando proyecto..." />;
    }

    if (isNotFound) {
        return (
            <div className="flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] flex items-center justify-center min-h-[60vh] p-6 text-center">
                <div className="bg-surface border border-slate-200/90 dark:border-zinc-800 rounded-xl p-8 max-w-md w-full flex flex-col items-center gap-4 shadow-sm">
                    <AlertTriangle size={36} className="text-red-500" strokeWidth={1.5} />
                    <h3 className="text-sm font-semibold text-text-main uppercase tracking-widest">Instrumento no encontrado</h3>
                    <p className="text-xs text-text-dim leading-relaxed">
                        El instrumento curricular solicitado no existe o ha sido eliminado del sistema.
                    </p>
                    <button onClick={() => navigate(urlPrefix)} className="px-4 py-2.5 rounded-lg bg-[#0070f3] hover:bg-[#0060df] text-white text-xs font-semibold tracking-tight transition-all shadow-sm w-full text-center cursor-pointer">
                        Volver a Asignaturas
                    </button>
                </div>
            </div>
        );
    }

    if (isUnauthorized) {
        return (
            <div className="flex-1 bg-[#f8fafc] dark:bg-[#0b0d11] flex items-center justify-center min-h-[60vh] p-6 text-center">
                <div className="bg-surface border border-slate-200/90 dark:border-zinc-800 rounded-xl p-8 max-w-md w-full flex flex-col items-center gap-4 shadow-sm">
                    <Shield size={36} className="text-red-500" strokeWidth={1.5} />
                    <h3 className="text-sm font-semibold text-text-main uppercase tracking-widest">Acceso Restringido</h3>
                    <p className="text-xs text-text-dim leading-relaxed">
                        No tienes permisos para visualizar ni participar en este instrumento curricular.
                    </p>
                    <button onClick={() => navigate(urlPrefix)} className="px-4 py-2.5 rounded-lg bg-[#0070f3] hover:bg-[#0060df] text-white text-xs font-semibold tracking-tight transition-all shadow-sm w-full text-center cursor-pointer">
                        Volver a Asignaturas
                    </button>
                </div>
            </div>
        );
    }

    const handleCloseEditor = () => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('from') === 'revision') {
            navigate(`/documentacion/revision-tecnica/${resolvedProjectUuid}`);
            return;
        }

        if (params.get('from') === 'sala') {
            const carreraId = params.get('carrera');
            const perId = params.get('periodo');
            if (carreraId) {
                navigate(`/documentacion/carrera/${carreraId}/sala-curricular${perId ? `?periodo=${encodeURIComponent(perId)}` : ''}`);
                return;
            }
            navigate('/salas-curriculares');
            return;
        }

        const expedienteId = params.get('expediente');
        if (expedienteId) {
            navigate(`/documentacion/expediente/${encodeURIComponent(expedienteId)}`);
            return;
        }

        if (params.get('from') === 'mis-proyectos' || location.pathname.includes('/mis-proyectos') || urlPrefix.includes('mis-proyectos')) {
            navigate('/documentacion/mis-proyectos');
            return;
        }

        if (templateCode === 'PEA_OFICIAL' || activeDocument === 'PEA_OFICIAL') {
            navigate(urlPrefix || '/documentacion/mis-proyectos');
            return;
        }
        setActiveDocument(null);
    };

    if (activeDocument) {
        const editorUuid = subDocumentUuids[activeDocument];

        if (!editorUuid) {
            return <FullscreenLoader message="Resolviendo documento..." />;
        }

        const estadoActual = currentProject?.status || currentProject?.estado || '';
        const esEstadoSubsanable =
            estadoActual === 'Borrador' ||
            estadoActual === 'Observado' ||
            estadoActual === 'Corregido' ||
            estadoActual === 'En Corrección' ||
            estadoActual === 'NoIniciado' ||
            estadoActual === 'SinIniciar';

        const esPeriodoHistorico = Boolean(currentProject?.esPeriodoHistorico);
        const isReadOnly = esPeriodoHistorico
            ? true
            : currentProject
                ? (typeof currentProject.puedeEditar === 'boolean'
                    ? !currentProject.puedeEditar
                    : estadoActual === 'Finalizado' || estadoActual === 'Aprobado')
                : false;
        const readOnlyReason: 'period' | 'state' | 'membership' | 'review' = esPeriodoHistorico
            ? 'period'
            : isReadOnly
                ? (!esEstadoSubsanable ? 'state' : 'membership')
                : 'state';

        const canSignDocument = currentProject.puedeFirmar;
        const isCollaborativeDoc = Boolean(
            currentProject.esColaborativo ||
            currentProject.peaData?.es_colaborativo ||
            currentProject.peaData?.esColaborativo ||
            (currentProject.peaData?.estado_colaboracion ?? currentProject.peaData?.estadoColaboracion) === 'Aprobada'
        );

        return (
            <DocumentEditor
                templateCode={activeDocument}
                initialData={preloadedData}
                entityUuid={resolvedProjectUuid || undefined}
                onClose={handleCloseEditor}
                readOnly={isReadOnly}
                readOnlyReason={readOnlyReason}
                projectStatus={currentProject.status}
                canSign={canSignDocument}
                isCollaborative={isCollaborativeDoc}
            />
        );
    }

    return (
        <div className="h-screen w-full flex flex-col bg-[#f8fafc] dark:bg-[#0b0d11] overflow-hidden transition-colors duration-300">
            <WorkspaceHeader
                currentProject={currentProject}
                isSidebarCollapsed={isSidebarCollapsed}
                urlPrefix={urlPrefix}
            />

            <div className="flex-1 overflow-y-auto">
                <main className="max-w-[1600px] mx-auto p-4 md:p-10 animate-fade-up">
                    <WorkspaceTitle
                        currentProject={currentProject}
                        user={user}
                        templateCode={templateCode}
                        setActiveDocument={setActiveDocument}
                    />

                    <div className="flex flex-col lg:grid lg:grid-cols-[1fr_300px] gap-4 lg:items-start">
                        <div className="flex flex-col gap-3">
                            <CacesWorkflow
                                currentProject={currentProject}
                                projectDocuments={projectDocuments}
                                templateCode={templateCode}
                                isAdmin={isAdmin}
                                urlPrefix={urlPrefix}
                                resolvedProjectUuid={resolvedProjectUuid}
                                setActiveDocument={setActiveDocument}
                                resolveDocumentInstance={resolveDocumentInstance}
                                navigate={navigate}
                            />
                        </div>

                        <div className="lg:sticky lg:top-0 flex flex-col gap-3">
                            <WorkspaceSidebar
                                currentProject={currentProject}
                                projectDocuments={projectDocuments}
                                resolvedProjectUuid={resolvedProjectUuid}
                                setActiveDocument={setActiveDocument}
                                isAdmin={isAdmin}
                            />
                        </div>
                    </div>
                </main>
            </div>
        </div>
    );
};

export default DocumentWorkspace;
