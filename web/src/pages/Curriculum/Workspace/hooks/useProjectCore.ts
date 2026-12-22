import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { curriculumProjectService } from '../../../../services/curriculumProjectService';
import { documentInstanceService } from '../../../../services/documentInstanceService';
import { documentPortfolioService } from '../../../../services/documentPortfolioService';
import { getCachedPeriodosAcademicos } from '../../../../services/periodosService';
import { useAuth } from '../../../../api/AuthContext';
import { useNotifications } from '../../../../api/NotificationsContext';
import { useConfirm } from '../../../../api/ConfirmContext';
import {
    buildWorkspacePath,
    editParamToTemplateCode,
    isLegacyEditParam,
    isLegacyTemplateUrlSegment,
    slugToTemplateCode,
    templateCodeToEditParam,
} from '../../../../core/documents/templateUrl';

export const mapInvestigador = (inv: any) => {
    if (!inv) return inv;
    return {
        ...inv,
        nivelAcademico: inv.nivelAcademico ?? inv.nivel_academico ?? null,
        fechaInicio: inv.fechaInicio ?? inv.fecha_inicio ?? null,
        fechaFin: inv.fechaFin ?? inv.fecha_fin ?? null,
        motivoCambio: inv.motivoCambio ?? inv.motivo_cambio ?? null,
        horasSemanales: inv.horasSemanales ?? inv.horas_semanales ?? null,
        horasDisponibles: inv.horasDisponibles ?? inv.horas_disponibles ?? null,
        horasAsignadas: inv.horasAsignadas ?? inv.horas_asignadas ?? null,
        firmaHabilitada: inv.firmaHabilitada ?? inv.firma_habilitada ?? null,
    };
};

export function useProjectCore() {
    const { projectUuid, templateCode: templateSlug } = useParams<{ projectUuid: string; templateCode: string }>();
    const templateCode = templateSlug ? slugToTemplateCode(templateSlug) : 'PEA_OFICIAL';
    const { user, isAdmin, roles } = useAuth();
    const { addToast } = useNotifications();
    const confirm = useConfirm();
    const navigate = useNavigate();
    const location = useLocation();

    const queryParams = new URLSearchParams(location.search);
    const isMisProyectos = location.pathname.includes('/mis-proyectos') || queryParams.get('from') === 'mis-proyectos';
    const urlPrefix = isMisProyectos ? '/documentacion/mis-proyectos' : '/documentacion';

    const isPeaTemplate = templateCode === 'PEA_OFICIAL';

    const editParam = queryParams.get('edit');
    const sectionParam = queryParams.get('section');
    const activeDocument = editParam
        ? editParamToTemplateCode(editParam, templateCode)
        : (sectionParam ? templateCode : templateCode);

    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
        return localStorage.getItem('sidebar_collapsed') === 'true';
    });

    useEffect(() => {
        const handleStateChange = (e: Event) => {
            const customEvent = e as CustomEvent;
            if (customEvent.detail && typeof customEvent.detail.isCollapsed === 'boolean') {
                setIsSidebarCollapsed(customEvent.detail.isCollapsed);
            }
        };
        window.addEventListener('dosier-sidebar-state-change', handleStateChange);
        return () => window.removeEventListener('dosier-sidebar-state-change', handleStateChange);
    }, []);

    useEffect(() => {
        if (!templateSlug || !projectUuid || !isLegacyTemplateUrlSegment(templateSlug)) return;
        navigate(buildWorkspacePath(templateCode, projectUuid, location.search, urlPrefix), { replace: true });
    }, [templateSlug, templateCode, projectUuid, location.search, navigate, urlPrefix]);

    useEffect(() => {
        if (!editParam || !isLegacyEditParam(editParam)) return;
        const searchParams = new URLSearchParams(location.search);
        searchParams.set('edit', templateCodeToEditParam(editParamToTemplateCode(editParam, templateCode)));
        navigate({ search: searchParams.toString() }, { replace: true });
    }, [editParam, templateCode, location.search, navigate]);

    const [currentProject, setCurrentProject] = useState<any>(null);
    const [projectDocuments, setProjectDocuments] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [resolvedProjectUuid, setResolvedProjectUuid] = useState<string | null>(projectUuid || null);
    const [subDocumentUuids, setSubDocumentUuids] = useState<Record<string, string>>({});
    const [resolvingDocument, setResolvingDocument] = useState<string | null>(null);
    const [isUnauthorized, setIsUnauthorized] = useState(false);
    const [isNotFound, setIsNotFound] = useState(false);
    const [iniciandoEjecucion, setIniciandoEjecucion] = useState(false);

    const setActiveDocument = useCallback((doc: string | null) => {
        const searchParams = new URLSearchParams(location.search);
        if (doc) {
            searchParams.set('edit', templateCodeToEditParam(doc));
        } else {
            searchParams.delete('edit');
            searchParams.delete('section');
        }
        navigate({ search: searchParams.toString() }, { replace: true });
    }, [location.search, navigate]);

    useEffect(() => {
        if (projectUuid) {
            setResolvedProjectUuid(projectUuid);
        }
    }, [projectUuid]);

    const fetchProject = useCallback(async (onProjectFetched?: (data: any) => void) => {
        if (!resolvedProjectUuid) return;

        // Flujo multi-documento por instanceUuid (Plan Analítico, Guías APE, Tutorías, Informes de Carrera, etc.)
        if (!isPeaTemplate) {
            try {
                const [inst, caps] = await Promise.all([
                    documentInstanceService.getById(resolvedProjectUuid),
                    documentPortfolioService.getCapabilities(resolvedProjectUuid).catch(() => null),
                ]);

                if (inst && (inst.uuid || inst.Uuid)) {
                    const instUuid = inst.uuid || inst.Uuid;
                    const effectiveCode = inst.template_code || inst.templateCode || templateCode;
                    const workflowState = caps?.workflow_state || inst.workflow_state || inst.workflowState || 'Borrador';
                    const roleAccess = caps?.rol_acceso || 'Propietario';

                    if (roleAccess === 'SinAcceso' && !isAdmin) {
                        setIsUnauthorized(true);
                        setIsLoading(false);
                        return;
                    }

                    const cachedPeriodos = getCachedPeriodosAcademicos();
                    const activePeriodId = cachedPeriodos?.find(p => p.es_activo)?.id_periodo;
                    const instPeriodId = inst.id_periodo || inst.idPeriodo;
                    const isPeriodLocked = Boolean(
                        (caps && caps.rol_acceso === 'Lector') ||
                        (activePeriodId && instPeriodId && String(instPeriodId).trim().toUpperCase() !== activePeriodId.trim().toUpperCase())
                    );

                    const multiDocProject = {
                        id: instUuid.substring(0, 8).toUpperCase(),
                        uuid: instUuid,
                        entityUuid: inst.entity_uuid || inst.entityUuid || instUuid,
                        title: inst.titulo_instancia || inst.title || effectiveCode,
                        status: workflowState,
                        esParticipante: roleAccess !== 'SinAcceso',
                        puedeEditar: isPeriodLocked ? false : (caps ? caps.puede_editar : (inst.estado ?? inst.state ?? 1) < 3),
                        puedeFirmar: isPeriodLocked ? false : (caps ? caps.puede_firmar : false),
                        esPeriodoHistorico: isPeriodLocked,
                        esColaborativo: true,
                        instanceData: inst,
                        capabilities: caps,
                    };

                    setCurrentProject(multiDocProject);
                    setProjectDocuments([inst]);
                    setSubDocumentUuids(prev => ({ ...prev, [effectiveCode]: instUuid, [templateCode]: instUuid }));
                    setIsNotFound(false);
                    setIsUnauthorized(false);
                    if (onProjectFetched) onProjectFetched(inst);
                    setIsLoading(false);
                    return;
                }
            } catch (e: any) {
                if (e?.response?.status === 403 || e?.response?.status === 401) {
                    setIsUnauthorized(true);
                    setIsLoading(false);
                    return;
                }
                // Si no existe como instanceUuid directo, continuar con fallback legacy por entityUuid
            }
        }

        let retries = 3;
        let success = false;
        let res: any = null;
        let resDocs: any = null;
        let forbidden = false;
        let isNotFound = false;

        while (retries > 0 && !success) {
            try {
                const [projectDetailData, docsData] = await Promise.all([
                    curriculumProjectService.getProjectDetail(resolvedProjectUuid, isPeaTemplate),
                    documentInstanceService.getByEntity(resolvedProjectUuid)
                ]);
                res = { data: projectDetailData };
                resDocs = { data: docsData };
                success = true;
            } catch (e: any) {
                retries--;
                if (e?.response?.status === 403 || e?.response?.status === 401) {
                    retries = 0;
                    forbidden = true;
                } else if (e?.response?.status === 404) {
                    if (retries > 0) {
                        console.warn(`[DOSIER] Detalle no encontrado (404), reintentando en 1s... (${retries} intentos restantes)`);
                        await new Promise(resolve => setTimeout(resolve, 1000));
                    } else {
                        isNotFound = true;
                    }
                } else {
                    retries = 0;
                    console.error("[DOSIER] Error al cargar la entidad:", e);
                }
            }
        }

        if (forbidden) {
            setIsUnauthorized(true);
            setIsLoading(false);
            return;
        }

        if (success && res) {
            let projectData: any;

            if (isPeaTemplate) {
                const rawData = res.data || {};
                const pea = rawData.peaData || rawData;
                const isDocenteRole = user?.roles?.includes('dosier_docente') || user?.roles?.includes('DOCENTE') || user?.role === 'dosier_docente' || user?.role === 'Docente';
                const userIdentifiers = [
                    user?.id_referencia,
                    user?.idSigafi,
                    user?.id_sigafi,
                    (user as any)?.cedula,
                    user?.id?.toString(),
                    user?.id_usuario?.toString(),
                    user?.usuario
                ].filter(Boolean) as string[];

                const docenteNombre = pea.nombre_docente_elaborador || pea.nombreDocenteElaborador || rawData.director_nombre || user?.nombre_completo || 'Docente Responsable';
                const idDocenteElab = pea.id_docente_elaborador || pea.idDocenteElaborador;
                const isDocenteTitular = Boolean(
                    isAdmin ||
                    (idDocenteElab && userIdentifiers.some(id => id.trim().toLowerCase() === idDocenteElab.trim().toLowerCase()))
                );

                const peaState = pea.estado || rawData.estado || rawData.status || 'Borrador';
                const cachedPeriodos = getCachedPeriodosAcademicos();
                const activePeriodId = cachedPeriodos?.find(p => p.es_activo)?.id_periodo;
                const peaPeriodId = pea.id_periodo || pea.idPeriodo;
                const esPeriodoHistorico = Boolean(
                    pea.es_periodo_historico ??
                    pea.esPeriodoHistorico ??
                    (activePeriodId && peaPeriodId && String(peaPeriodId).trim().toUpperCase() !== activePeriodId.trim().toUpperCase())
                );
                const userRolesList = user?.roles || [];
                const isCoordCarrera = userRolesList.includes('dosier_coord_carrera') || user?.role === 'dosier_coord_carrera';
                const isCoordAcad = userRolesList.includes('dosier_coord_acad') || user?.role === 'dosier_coord_acad';
                const isVicerrector = userRolesList.includes('dosier_vicerrector') || user?.role === 'dosier_vicerrector';
                const isAuthority = isAdmin || isCoordCarrera || isCoordAcad || isVicerrector;

                // Las autoridades curriculares (Coordinadores, Vicerrectorado y Admin) pueden editar y ajustar datos del PEA durante la formulación y la revisión
                const isEditableForAuthority = isAuthority && (
                    peaState === 'EnRevision' ||
                    peaState === 'Observado' ||
                    peaState === 'Corregido' ||
                    peaState === 'Borrador' ||
                    peaState === 'En Corrección' ||
                    peaState === 'NoIniciado'
                );

                const isEstadoSubsanable = peaState === 'Borrador' || peaState === 'Observado' || peaState === 'Corregido' || peaState === 'En Corrección' || peaState === 'NoIniciado' || !pea.estado;

                const canEditPea = esPeriodoHistorico
                    ? false
                    : Boolean(
                        isAdmin ||
                        isEditableForAuthority ||
                        ((isDocenteTitular || isDocenteRole) && isEstadoSubsanable)
                    );

                // OBLIGATORIO: Solo el docente titular asignado a la materia puede firmar la etapa de elaboración del PEA
                let canSignPea = false;
                if (!esPeriodoHistorico) {
                    if (peaState === 'Borrador' || peaState === 'Observado' || peaState === 'Corregido' || peaState === 'En Corrección' || peaState === 'NoIniciado') {
                        canSignPea = Boolean(isDocenteTitular || isDocenteRole || isAdmin);
                    } else if (peaState === 'EnRevision') {
                        canSignPea = Boolean(isCoordCarrera || isAdmin);
                    } else if (peaState === 'RevisadoCoord') {
                        canSignPea = Boolean(isCoordAcad || isAdmin);
                    } else if (peaState === 'RevisadoAcad') {
                        canSignPea = Boolean(isVicerrector || isAdmin);
                    }
                }

                projectData = {
                    id: pea.codigo_asignatura || pea.codigoAsignatura || rawData.codigo_institucional || `PEA-${pea.id_pea || pea.idPea || '001'}`,
                    uuid: pea.uuid || rawData.uuid || resolvedProjectUuid,
                    title: pea.nombre_asignatura || pea.nombreAsignatura || rawData.titulo || rawData.title || 'Programa de Estudio de la Asignatura',
                    status: pea.estado || rawData.estado || 'Borrador',
                    presupuesto: 0,
                    linea: pea.semestre_nivel || pea.semestreNivel || 'Nivel Académico',
                    directorProyecto: docenteNombre,
                    esParticipante: true,
                    puedeEditar: canEditPea,
                    puedeSolicitarCambioEquipo: false,
                    puedeFirmar: canSignPea,
                    esPeriodoHistorico,
                    isDocenteTitular: isDocenteTitular || isDocenteRole,
                    puntajeEvaluacion: null,
                    grupoInvestigacion: '',
                    grupoInvestigacionUuid: '',
                    tieneGrupoInvestigacion: false,
                    dominio: pea.modalidad || 'Presencial',
                    descripcion: `Programa de Estudio de la Asignatura (PEA) para ${pea.nombre_asignatura || rawData.titulo || ''}.`,
                    carrera: pea.nombre_carrera || pea.nombreCarrera || rawData.carrera || '',
                    convocatoria: pea.nombre_periodo || pea.nombrePeriodo || pea.periodo || pea.id_periodo || pea.idPeriodo || '',
                    convocatoriaMontoMaximo: null,
                    fechaInicio: pea.fecha_creacion || null,
                    fechaFin: null,
                    fechaLimiteSubsanacion: null,
                    isPea: true,
                    esColaborativo: Boolean(
                        rawData.es_colaborativo ??
                        pea.es_colaborativo ??
                        pea.esColaborativo ??
                        ((pea.estado_colaboracion ?? pea.estadoColaboracion) === 'Aprobada')
                    ),
                    peaData: pea
                };
            } else {
                const directorObj = (res.data.investigadores || []).find((inv: any) =>
                    inv.rol?.toLowerCase().includes('director') || inv.rol?.toLowerCase().includes('principal')
                );
                const directorNombre = directorObj
                    ? (directorObj.nombres_completos || directorObj.nombresCompletos || `${directorObj.nombre || ''} ${directorObj.apellido || ''}`.trim())
                    : '';

                const userCedula = user?.idSigafi || user?.id_sigafi || (user as any)?.cedula || '';
                const userInternalId = user?.id?.toString() || (user as any)?.id_usuario?.toString() || '';
                const isUserInInvestigadores = (res.data.investigadores || []).some((inv: any) =>
                    (inv.cedula && inv.cedula === userCedula) ||
                    (inv.idUsuario && inv.idUsuario.toString() === userInternalId) ||
                    (inv.id_usuario && inv.id_usuario.toString() === userInternalId) ||
                    (inv.id && inv.id.toString() === userInternalId)
                );
                const isUserDirector = directorObj && (
                    (directorObj.cedula && directorObj.cedula === userCedula) ||
                    (directorObj.idUsuario && directorObj.idUsuario.toString() === userInternalId) ||
                    (directorObj.id_usuario && directorObj.id_usuario.toString() === userInternalId)
                );
                const esParticipante = isUserInInvestigadores || isUserDirector || (res.data.puede_firmar ?? res.data.puedeFirmar ?? false);

                projectData = {
                    id: res.data.uuid.substring(0, 8).toUpperCase(),
                    uuid: res.data.uuid,
                    title: res.data.titulo?.trim() || '(Sin título)',
                    status: res.data.estado || 'Borrador',
                    presupuesto: res.data.costoTotal ?? res.data.costo_total ?? res.data.CostoTotal ?? 0,
                    linea: res.data.linea_investigacion || 'No definida',
                    directorProyecto: directorNombre,
                    esParticipante: !!esParticipante,
                    puedeEditar: (res.data.puede_editar ?? res.data.puedeEditar ?? res.data.PuedeEditar ?? false) &&
                        (res.data.estado === 'Borrador' || res.data.estado === 'En Corrección' || res.data.estado === 'Prepropuesta' || res.data.estado === 'Prepropuesta Rechazada'),
                    puedeSolicitarCambioEquipo: res.data.puede_solicitar_cambio_equipo ?? res.data.puedeSolicitarCambioEquipo ?? false,
                    puedeFirmar: res.data.puede_firmar ?? res.data.puedeFirmar ?? res.data.PuedeFirmar ?? false,
                    puntajeEvaluacion: res.data.puntaje_evaluacion ?? res.data.puntajeEvaluacion ?? res.data.PuntajeEvaluacion ?? null,
                    grupoInvestigacion: '',
                    grupoInvestigacionUuid: '',
                    tieneGrupoInvestigacion: false,
                    dominio: res.data.dominio || '',
                    descripcion: res.data.descripcion_proyecto || res.data.descripcionProyecto || '',
                    carrera: res.data.carrera || '',
                    convocatoria: '',
                    convocatoriaMontoMaximo: null,
                    fechaInicio: res.data.fecha_inicio || res.data.fechaInicio || null,
                    fechaFin: res.data.fecha_fin || res.data.fechaFin || null,
                    fechaLimiteSubsanacion: res.data.fecha_limite_subsanacion || res.data.fechaLimiteSubsanacion || null,
                    esColaborativo: Array.isArray(res.data.investigadores) && res.data.investigadores.length > 1
                };
            }

            setCurrentProject(projectData);
            if (resDocs && Array.isArray(resDocs.data)) {
                setProjectDocuments(resDocs.data);
            }
            setIsNotFound(false);
            if (onProjectFetched) {
                onProjectFetched(res.data);
            }
        } else if (isNotFound) {
            setIsNotFound(true);
            setCurrentProject(null);
            setProjectDocuments([]);
            if (onProjectFetched) {
                onProjectFetched(null);
            }
        } else {
            setIsUnauthorized(true);
        }
        setIsLoading(false);
    }, [resolvedProjectUuid, user, isPeaTemplate, isAdmin]);

    const resolveDocumentInstance = useCallback(async (docTemplateCode: string) => {
        if (subDocumentUuids[docTemplateCode]) {
            setActiveDocument(docTemplateCode);
            return;
        }
        if (!resolvedProjectUuid) return;
        setResolvingDocument(docTemplateCode);
        try {
            const isPeaDoc = docTemplateCode === 'PEA_OFICIAL';
            const instanceData = await documentInstanceService.resolve({
                templateCode: docTemplateCode,
                entityUuid: resolvedProjectUuid,
                title: isPeaDoc
                    ? `PEA — ${currentProject?.title || 'Programa de Estudio de la Asignatura'}`
                    : `${docTemplateCode === 'RUBRICA_EVALUACION' ? 'Rúbrica de Evaluación' : docTemplateCode} — ${currentProject?.title || ''}`,
                entityType: isPeaDoc ? 'PEA' : 'Proyecto'
            });
            const instanceUuid = instanceData?.uuid || instanceData?.Uuid;
            if (instanceUuid) {
                setSubDocumentUuids(prev => ({ ...prev, [docTemplateCode]: instanceUuid }));
                setActiveDocument(docTemplateCode);
            }
        } catch (err) {
            console.error(`[DOSIER] Error al resolver instancia de documento ${docTemplateCode}:`, err);
            addToast("Error de Documento", "No se pudo abrir el documento. Inténtelo de nuevo.", "error");
        } finally {
            setResolvingDocument(null);
        }
    }, [resolvedProjectUuid, subDocumentUuids, currentProject?.title, addToast, setActiveDocument]);

    useEffect(() => {
        if (activeDocument && resolvedProjectUuid) {
            const isPrimaryDocument = activeDocument.toUpperCase() === templateCode.toUpperCase();
            const needsResolve = !isPrimaryDocument 
                ? !subDocumentUuids[activeDocument] 
                : !subDocumentUuids[activeDocument]; // El principal ahora también se resuelve dinámicamente

            if (needsResolve && !resolvingDocument) {
                resolveDocumentInstance(activeDocument);
            }
        }
    }, [activeDocument, resolvedProjectUuid, templateCode, subDocumentUuids, resolvingDocument, resolveDocumentInstance, projectUuid]);

    const handleIniciarEjecucion = async () => {
        const uuid = resolvedProjectUuid || currentProject?.uuid;
        if (!uuid) return;
        if (!await confirm({
            title: "Enviar a Revisión",
            message: "¿Desea enviar este instrumento curricular a revisión de Coordinación de Carrera?",
            confirmText: "Enviar",
            cancelText: "Cancelar",
            variant: "warning"
        })) return;
        setIniciandoEjecucion(true);
        try {
            await curriculumProjectService.transitionState(uuid, 'EnRevision');
            const detail = await curriculumProjectService.getProjectDetail(uuid);
            setCurrentProject((prev: any) => ({
                ...prev,
                status: detail.estado || 'EnRevision',
                codigoInstitucional: detail.codigo_institucional || detail.codigoInstitucional,
            }));
            addToast("Envío a Revisión", "El instrumento ha sido enviado a revisión curricular exitosamente.", "success");
            window.dispatchEvent(new CustomEvent('dosier-projects-changed'));
        } catch (e: any) {
            addToast("Error al Enviar a Revisión", e?.response?.data?.message ?? 'No se pudo enviar a revisión.', "error");
        } finally {
            setIniciandoEjecucion(false);
        }
    };

    return {
        projectUuid,
        templateSlug,
        templateCode,
        user,
        isAdmin,
        roles,
        navigate,
        location,
        urlPrefix,
        activeDocument,
        setActiveDocument,
        isSidebarCollapsed,
        currentProject,
        setCurrentProject,
        projectDocuments,
        isLoading,
        resolvedProjectUuid,
        subDocumentUuids,
        resolvingDocument,
        isUnauthorized,
        isNotFound,
        iniciandoEjecucion,
        fetchProject,
        resolveDocumentInstance,
        handleIniciarEjecucion
    };
}
