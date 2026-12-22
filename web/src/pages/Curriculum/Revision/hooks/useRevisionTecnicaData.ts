import { useState, useEffect, useCallback, useRef } from 'react';
import { FIELD_LABELS } from '../types/revisionTecnicaTypes';
import type { ProjectDetail, SectionComment } from '../types/revisionTecnicaTypes';
import { documentInstanceService } from '../../../../services/documentInstanceService';
import { documentTemplateService } from '../../../../services/documentTemplateService';
import { curriculumProjectService } from '../../../../services/curriculumProjectService';
import {
    getPeaByUuid,
    firmarPea,
    cambiarEstadoPea,
    type PeaDto
} from '../../../../services/peaService';
import {
    documentPortfolioService,
    type DocumentCapabilities,
    type DocumentValidationResultDto
} from '../../../../services/documentPortfolioService';
import { DocumentTemplateRegistry } from '../../../../core/documents/registry/DocumentTemplateRegistry';
import { recordRecentSubjectOpen } from '../../../../utils/recentSubjectStorage';
import { useAuth } from '../../../../api/AuthContext';

interface UseRevisionTecnicaDataParams {
    projectUuid: string | undefined;
    isInstanceRoute?: boolean;
    navigate: (path: string) => void;
    addToast: (title: string, message: string, type?: 'success' | 'error' | 'warning' | 'info' | 'default', url?: string, onUndo?: () => void | Promise<void>) => void;
    confirm: (options: { title: string; message: string; confirmText?: string; cancelText?: string; variant?: 'primary' | 'destructive' | 'warning' }) => Promise<boolean>;
    comments: Record<string, SectionComment[]>;
    setComments: React.Dispatch<React.SetStateAction<Record<string, SectionComment[]>>>;
    activeCommentField: string;
    setContextualInput: (val: string) => void;
}

export const useRevisionTecnicaData = ({
    projectUuid,
    isInstanceRoute = false,
    navigate: _navigate,
    addToast,
    confirm,
    comments,
    setComments: _setComments
}: UseRevisionTecnicaDataParams) => {
    const { isCoordAcad, isVicerrector, isAdmin } = useAuth();
    const addToastRef = useRef(addToast);
    const confirmRef = useRef(confirm);

    useEffect(() => {
        addToastRef.current = addToast;
        confirmRef.current = confirm;
    }, [addToast, confirm]);

    const [project, setProject] = useState<ProjectDetail | null>(null);
    const [rawPea, setRawPea] = useState<PeaDto | null>(null);
    const [resolvedInstanceUuid, setResolvedInstanceUuid] = useState<string | undefined>(undefined);
    const [resolvedPeaUuid, setResolvedPeaUuid] = useState<string | undefined>(undefined);
    const [templateCode, setTemplateCode] = useState<string>('PEA_OFICIAL');
    const [templateName, setTemplateName] = useState<string>('Programa de Estudio de la Asignatura (PEA)');
    const [isPeaDocument, setIsPeaDocument] = useState<boolean>(!isInstanceRoute);
    const [capabilities, setCapabilities] = useState<DocumentCapabilities | null>(null);
    const [validationResult, setValidationResult] = useState<DocumentValidationResultDto | null>(null);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [pdfUrl, setPdfUrl] = useState<string | null>(null);
    const [loadingPdf, setLoadingPdf] = useState(false);
    const [docSnapshot, setDocSnapshot] = useState<any>({});
    const [templateBlocks, setTemplateBlocks] = useState<any[]>([]);
    const [templateSections, setTemplateSections] = useState<any[]>([]);

    const loadTemplateBlocks = useCallback(async (uuid: string, preloadedInstance?: any, codeOverride?: string) => {
        try {
            let loadedBlocks: any[] = [];
            const effectiveCode = codeOverride || preloadedInstance?.template_code || preloadedInstance?.templateCode || 'PEA_OFICIAL';

            try {
                const instanceRes = preloadedInstance !== undefined
                    ? preloadedInstance
                    : await documentInstanceService.resolve({
                        templateCode: effectiveCode,
                        entityUuid: uuid
                    });

                const instanceUuid = instanceRes?.uuid || (instanceRes as any)?.Uuid;
                if (instanceUuid) {
                    try {
                        const uiConfigRes = await documentInstanceService.getUiConfig(instanceUuid);
                        if (uiConfigRes?.sections && Array.isArray(uiConfigRes.sections)) {
                            setTemplateSections(uiConfigRes.sections);
                        }
                    } catch {}
                }

                const snapshotJson = (instanceRes as any)?.templateConfigSnapshotJson || instanceRes?.template_config_snapshot_json;
                if (snapshotJson) {
                    const parsed = JSON.parse(snapshotJson);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        loadedBlocks = parsed;
                    }
                }
            } catch (err) {
                console.warn('[DOSIER] No se pudo obtener snapshot congelado de la instancia, usando fallback.', err);
            }

            if (loadedBlocks.length === 0) {
                try {
                    const uiConfigRes = await documentInstanceService.getTemplateUiConfig(effectiveCode);
                    if (uiConfigRes?.sections && Array.isArray(uiConfigRes.sections)) {
                        setTemplateSections(uiConfigRes.sections);
                    }
                } catch {}

                const tmplRes = await documentTemplateService.getTemplateByCode(effectiveCode).catch(() => null);
                const rawHtml = tmplRes?.htmlContent || (tmplRes as any)?.html_content;
                if (rawHtml) {
                    const match = rawHtml.match(/<!-- DOSIER_SECTIONS_JSON:\s*(.*?) -->/);
                    if (match && match[1]) {
                        try {
                            const decoded = decodeURIComponent(escape(atob(match[1])));
                            loadedBlocks = JSON.parse(decoded);
                        } catch {}
                    }
                }
            }

            setTemplateBlocks(loadedBlocks);
        } catch (e) {
            console.error('[DOSIER] Error al cargar bloques de plantilla:', e);
        }
    }, []);

    const loadPdf = useCallback(async (uuid: string, preloadedInstance?: any) => {
        setLoadingPdf(true);
        try {
            const instanceRes = preloadedInstance !== undefined
                ? preloadedInstance
                : await documentInstanceService.resolve({
                    templateCode: 'PEA_OFICIAL',
                    entityUuid: uuid
                });
            const finalPath = (instanceRes as any)?.finalPdfPath || instanceRes?.final_pdf_path;

            const instanceUuid = instanceRes?.uuid || (instanceRes as any)?.Uuid;
            if (instanceUuid) {
                try {
                    const pdfBlob = await documentInstanceService.getInstancePdf(instanceUuid);
                    const typedBlob = new Blob([pdfBlob], { type: 'application/pdf' });
                    const blobUrl = URL.createObjectURL(typedBlob);
                    setPdfUrl(blobUrl);
                    return;
                } catch (pdfErr) {
                    console.warn('[DOSIER] Fallo al obtener PDF por instancia, intentando storage:', pdfErr);
                }
            }

            if (finalPath) {
                const cleanPath = finalPath.replace(/\\/g, '/');
                try {
                    const fileBlob = await documentInstanceService.getStorageFile(cleanPath);
                    const typedBlob = new Blob([fileBlob], { type: 'application/pdf' });
                    const blobUrl = URL.createObjectURL(typedBlob);
                    setPdfUrl(blobUrl);
                    return;
                } catch (storageErr) {
                    console.error('[DOSIER] El documento final no se encuentra en storage:', storageErr);
                    setPdfUrl(null);
                }
            }

            const projectDetail = await curriculumProjectService.getProjectDetail(uuid);
            const pdfBlob = await curriculumProjectService.generatePdf(projectDetail, true);
            const typedBlob = new Blob([pdfBlob], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(typedBlob);
            setPdfUrl(blobUrl);
        } catch (err) {
            console.error('[DOSIER] Error al cargar PDF del PEA:', err);
            setPdfUrl(null);
        } finally {
            setLoadingPdf(false);
        }
    }, []);

    const calculateMetrics = useCallback(async (uuid: string, pea: PeaDto, preloadedInstance?: any) => {
        try {
            let metadata: any = {};
            try {
                const instanceRes = preloadedInstance !== undefined
                    ? preloadedInstance
                    : await documentInstanceService.resolve({
                        templateCode: 'PEA_OFICIAL',
                        entityUuid: uuid
                    });
                const dataJson = (instanceRes as any)?.dataSnapshotJson || instanceRes?.data_snapshot_json || '{}';
                metadata = typeof dataJson === 'string' ? JSON.parse(dataJson) : (dataJson || {});
            } catch {}

            const rdaCarreraFromPea = Array.isArray(pea.resultadosAprendizaje)
                ? (pea.resultadosAprendizaje.find((r: any) => r.tipoRda === 'Carrera' || r.tipo_rda === 'Carrera')?.descripcion || '')
                : '';

            const rdaAsignaturaFromPea = Array.isArray(pea.resultadosAprendizaje)
                ? pea.resultadosAprendizaje.filter((r: any) => r.tipoRda !== 'Carrera' && r.tipo_rda !== 'Carrera')
                : [];

            const rawRdaAsig = metadata.ResultadosAprendizaje ?? metadata.resultados_aprendizaje ?? metadata.resultadosAprendizaje;
            const rdaFinal = (rawRdaAsig !== undefined && rawRdaAsig !== null && (typeof rawRdaAsig === 'string' ? rawRdaAsig.trim().length > 0 : rawRdaAsig.length > 0))
                ? rawRdaAsig
                : (rdaAsignaturaFromPea.length > 0 ? rdaAsignaturaFromPea : '');

            const rdaCarreraFinal = metadata.RdaCarrera || metadata.rda_carrera || metadata.rdacarrera || metadata.RDA_Carrera || rdaCarreraFromPea || '';

            const prerreqFinal = (Array.isArray(metadata.Prerrequisitos) && metadata.Prerrequisitos.length > 0)
                ? metadata.Prerrequisitos
                : (Array.isArray(metadata.prerrequisitos) && metadata.prerrequisitos.length > 0)
                ? metadata.prerrequisitos
                : (pea.prerrequisitos || []);

            const unidadesFinal = (Array.isArray(metadata.Unidades) && metadata.Unidades.length > 0)
                ? metadata.Unidades
                : (Array.isArray(metadata.unidades) && metadata.unidades.length > 0)
                ? metadata.unidades
                : (pea.unidades || []);

            // Sumar horas directamente desde las unidades temáticas curriculares (CACES / CES RRA Art. 21)
            let sumDocencia = 0;
            let sumPractica = 0;
            let sumAutonomo = 0;
            let sumTotalUnidades = 0;

            if (Array.isArray(unidadesFinal) && unidadesFinal.length > 0) {
                unidadesFinal.forEach((u: any) => {
                    const cd = Number(u.horasCD ?? u.HorasCD ?? u.horasDocencia ?? u.HorasDocencia ?? u.horas_docencia ?? u.horasDocente ?? u['2'] ?? 0);
                    const ape = Number(u.horasAPE ?? u.HorasAPE ?? u.horasPracticoExp ?? u.HorasPracticoExp ?? u.horas_practico_exp ?? u.horas_practica ?? u['3'] ?? 0);
                    const ta = Number(u.horasTA ?? u.HorasTA ?? u.horasAutonomo ?? u.HorasAutonomo ?? u.horas_autonomo ?? u['4'] ?? 0);
                    sumDocencia += cd;
                    sumPractica += ape;
                    sumAutonomo += ta;
                    sumTotalUnidades += (cd + ape + ta);
                });
            }

            const rawHorasCD = Number(metadata.HorasContactoDocente ?? metadata.horas_docencia ?? metadata.horasContactoDocente ?? pea.horasContactoDocente ?? (pea as any).horas_contacto_docente ?? 0);
            const rawHorasAPE = Number(metadata.HorasPracticoExperimental ?? metadata.horas_practica ?? metadata.horasPracticoExperimental ?? pea.horasPracticoExperimental ?? (pea as any).horas_practico_experimental ?? 0);
            const rawHorasTA = Number(metadata.HorasAutonomo ?? metadata.horas_autonomo ?? metadata.horasAutonomo ?? pea.horasAutonomo ?? (pea as any).horas_autonomo ?? 0);

            // Si las horas en cabecera están en 0 pero en las unidades el docente sí distribuyó la carga, usar la suma real de las unidades
            const finalHorasCD = (rawHorasCD > 0) ? rawHorasCD : sumDocencia;
            const finalHorasAPE = (rawHorasAPE > 0) ? rawHorasAPE : sumPractica;
            const finalHorasTA = (rawHorasCD > 0 || rawHorasAPE > 0) ? rawHorasTA : (sumAutonomo > 0 ? sumAutonomo : rawHorasTA);
            const finalTotalHoras = Number(metadata.TotalHorasAsignatura || metadata.total_horas || metadata.totalHorasAsignatura || pea.totalHorasAsignatura || (pea as any).total_horas_asignatura || sumTotalUnidades || 0);

            const finalPeriodo = metadata.Periodo || metadata.nombre_periodo || (pea as any).nombrePeriodo || (pea as any).nombre_periodo || pea.idPeriodo || '';
            const finalCodigoCarrera = metadata.CodigoCarrera || metadata.codigo_carrera || (pea as any).codigoCarrera || (pea as any).codigo_carrera || '';
            const finalCodigoAsignatura = metadata.CodigoAsignatura || metadata.codigo_asignatura || pea.codigoAsignatura || (pea as any).codigo_asignatura || '';

            const practicasFinal = (Array.isArray(metadata.ActividadesPracticas) && metadata.ActividadesPracticas.length > 0)
                ? metadata.ActividadesPracticas
                : (Array.isArray(metadata.actividades_practicas) && metadata.actividades_practicas.length > 0)
                ? metadata.actividades_practicas
                : (pea.actividadesPracticas || []);

            const evalsFinal = (Array.isArray(metadata.Evaluaciones) && metadata.Evaluaciones.length > 0)
                ? metadata.Evaluaciones
                : (Array.isArray(metadata.evaluaciones) && metadata.evaluaciones.length > 0)
                ? metadata.evaluaciones
                : (pea.evaluaciones || []);

            const bibliosFinal = (Array.isArray(metadata.Bibliografias) && metadata.Bibliografias.length > 0)
                ? metadata.Bibliografias
                : (Array.isArray(metadata.bibliografias) && metadata.bibliografias.length > 0)
                ? metadata.bibliografias
                : (pea.bibliografias || []);

            metadata = {
                ...metadata,
                // 1. Datos Generales
                NombreAsignatura: metadata.NombreAsignatura || metadata.nombre_asignatura || metadata.nombreAsignatura || pea.nombreAsignatura || '',
                CodigoAsignatura: finalCodigoAsignatura,
                CodigoCarrera: finalCodigoCarrera,
                Carrera: metadata.Carrera || metadata.nombreCarrera || pea.nombreCarrera || '',
                Modalidad: metadata.Modalidad || metadata.modalidad || pea.modalidad || 'Presencial',
                UnidadOrganizacion: metadata.UnidadOrganizacion || metadata.unidad_organizacion || metadata.unidadOrganizacion || pea.unidadOrganizacion || 'Unidad Profesional',
                Periodo: finalPeriodo,
                Nivel: metadata.Nivel || metadata.semestre_nivel || metadata.semestreNivel || pea.semestreNivel || '',
                TotalHorasAsignatura: finalTotalHoras,
                Creditos: metadata.Creditos || metadata.creditos || pea.creditos || 0,
                HorasContactoDocente: finalHorasCD,
                HorasPracticoExperimental: finalHorasAPE,
                HorasAutonomo: finalHorasTA,
                DocenteElaborador: metadata.DocenteElaborador || metadata.docente_elaborador || pea.nombreDocenteElaborador || pea.idDocenteElaborador || '',

                // 2. Objetivos
                ObjetivoAsignatura: metadata.ObjetivoAsignatura || metadata.objetivo_asignatura || metadata.objetivoAsignatura || pea.objetivoAsignatura || '',

                // 3. Prerrequisitos
                Prerrequisitos: prerreqFinal,

                // 4. RDA Carrera y Asignatura
                RdaCarrera: rdaCarreraFinal,
                ResultadosAprendizaje: rdaFinal,

                // 5. Contenidos
                Unidades: unidadesFinal,

                // 6. Metodología
                MetodologiaEnsenanza: metadata.MetodologiaEnsenanza || metadata.metodologia_ensenanza || metadata.metodologiaEnsenanza || pea.metodologiaEnsenanza || '',
                RecursosDidacticos: metadata.RecursosDidacticos || metadata.recursos_didacticos || metadata.recursosDidacticos || pea.recursosDidacticos || '',

                // 7. Prácticas
                ActividadesPracticas: practicasFinal,

                // 8. Evaluación
                EvaluacionAprendizaje: metadata.EvaluacionAprendizaje || metadata.evaluacion_aprendizaje || metadata.evaluacionAprendizaje || pea.evaluacionAprendizaje || '',
                Evaluaciones: evalsFinal,

                // 9. Bibliografía
                BibliografiaBasica: metadata.BibliografiaBasica || metadata.bibliografia_basica || metadata.bibliografiaBasica || '',
                BibliografiaConsulta: metadata.BibliografiaConsulta || metadata.bibliografia_consulta || metadata.bibliografiaConsulta || '',
                Bibliografias: bibliosFinal,

                // 10. Firmas
                FirmasResponsabilidad: metadata.FirmasResponsabilidad || {
                    DocenteNombre: pea.nombreDocenteElaborador || '',
                    DocenteCargo: 'Docente Titular',
                    CoordinadorCargo: 'Coordinador de Carrera',
                    CoordinadorAcadCargo: 'Coordinador Académico',
                    VicerrectorCargo: 'Vicerrectorado Académico'
                }
            };

            setDocSnapshot(metadata);

            // Sincronizar el modelo de proyecto para la cabecera y el cálculo normativo CES
            setProject(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    horas_docencia: finalHorasCD,
                    horas_practica: finalHorasAPE,
                    horas_autonomo: finalHorasTA,
                    horas_totales: finalTotalHoras,
                    periodo: finalPeriodo,
                    codigo_asignatura: finalCodigoAsignatura
                };
            });
        } catch (e) {
            console.error('[DOSIER] Error al calcular métricas colaborativas:', e);
        }
    }, []);

    const loadProjectData = useCallback(async () => {
        if (!projectUuid) return;
        setLoading(true);
        try {
            recordRecentSubjectOpen({ uuid: projectUuid });

            // 1. Intentar resolver primero como DocumentInstance agnóstica (multi-documento)
            let directInstance: any = null;
            try {
                directInstance = await documentInstanceService.getById(projectUuid);
            } catch {
                directInstance = null;
            }

            if (directInstance && (directInstance.uuid || directInstance.Uuid)) {
                const instUuid = directInstance.uuid || directInstance.Uuid;
                const code = (directInstance.template_code || directInstance.templateCode || 'PEA_OFICIAL').toUpperCase();
                const entityUuid = directInstance.entity_uuid || directInstance.entityUuid;
                const isPea = code === 'PEA_OFICIAL';

                setResolvedInstanceUuid(instUuid);
                setTemplateCode(code);
                setIsPeaDocument(isPea);

                const [capsRes, valRes] = await Promise.all([
                    documentPortfolioService.getCapabilities(instUuid).catch(() => null),
                    documentPortfolioService.validateInstance(instUuid).catch(() => null)
                ]);
                setCapabilities(capsRes);
                setValidationResult(valRes);

                if (isPea && entityUuid) {
                    const pea = await getPeaByUuid(entityUuid).catch(() => null);
                    if (pea) {
                        setRawPea(pea);
                        setResolvedPeaUuid(pea.uuid || entityUuid);
                        setTemplateName('Programa de Estudio de la Asignatura (PEA)');
                        const projectDetail: ProjectDetail = {
                            uuid: pea.uuid,
                            title: pea.nombreAsignatura || (pea as any).nombre_asignatura || directInstance.title || '(Sin asignatura)',
                            status: directInstance.workflow_state || directInstance.workflowState || pea.estado || 'Borrador',
                            presupuesto: 0,
                            convocatoriaMontoMaximo: null,
                            convocatoria: (pea as any).nombrePeriodo || (pea as any).nombre_periodo || pea.idPeriodo || '',
                            linea: pea.nombreCarrera || (pea as any).nombre_carrera || '',
                            carrera: pea.nombreCarrera || (pea as any).nombre_carrera || '',
                            dominio: pea.unidadOrganizacion || (pea as any).unidad_organizacion || '',
                            descripcion: pea.objetivoAsignatura || (pea as any).objetivo_asignatura || '',
                            directorProyecto: pea.nombreDocenteElaborador || (pea as any).nombre_docente_elaborador || 'Docente Titular',
                            codigo_asignatura: pea.codigoAsignatura || (pea as any).codigo_asignatura || '',
                            modalidad: pea.modalidad || 'Presencial',
                            semestre_nivel: pea.semestreNivel || (pea as any).semestre_nivel || '',
                            horas_totales: pea.totalHorasAsignatura || (pea as any).total_horas_asignatura || 0,
                            creditos: pea.creditos || 0,
                            horas_docencia: pea.horasContactoDocente || (pea as any).horas_contacto_docente || 0,
                            horas_practica: pea.horasPracticoExperimental || (pea as any).horas_practico_experimental || 0,
                            horas_autonomo: pea.horasAutonomo || (pea as any).horas_autonomo || 0,
                            docente_elaborador: pea.nombreDocenteElaborador || (pea as any).nombre_docente_elaborador || pea.idDocenteElaborador || '',
                            periodo: (pea as any).nombrePeriodo || (pea as any).nombre_periodo || pea.idPeriodo || '',
                            peaData: pea
                        };
                        setProject(projectDetail);
                        loadPdf(instUuid, directInstance);
                        await calculateMetrics(entityUuid, pea, directInstance);
                        await loadTemplateBlocks(entityUuid, directInstance, code);
                        return;
                    }
                }

                // Documento multi-plantilla genérico (PLAN_ANALITICO, SEGUIMIENTO_TUTORIAS, INFORME_ACOMPANAMIENTO_CARRERA, etc.)
                setRawPea(null);
                setResolvedPeaUuid(undefined);
                let parsedSnap: Record<string, any> = {};
                try {
                    const rawJson = directInstance.data_snapshot_json || directInstance.dataSnapshotJson || '{}';
                    parsedSnap = typeof rawJson === 'string' ? JSON.parse(rawJson) : (rawJson || {});
                } catch {
                    parsedSnap = {};
                }
                setDocSnapshot(parsedSnap);

                const registryMeta = DocumentTemplateRegistry[code];
                const resolvedTplName = registryMeta?.title || directInstance.template_name || code;
                setTemplateName(resolvedTplName);

                const docTitle =
                    directInstance.title ||
                    parsedSnap.NombreAsignatura ||
                    parsedSnap.nombre_asignatura ||
                    parsedSnap.Titulo ||
                    resolvedTplName;

                const genericDetail: ProjectDetail = {
                    uuid: instUuid,
                    title: docTitle,
                    status: directInstance.workflow_state || directInstance.workflowState || capsRes?.workflow_state || 'Borrador',
                    presupuesto: 0,
                    convocatoriaMontoMaximo: null,
                    convocatoria: parsedSnap.Periodo || parsedSnap.periodo || directInstance.id_periodo || '',
                    linea: parsedSnap.Carrera || parsedSnap.carrera || '',
                    carrera: parsedSnap.Carrera || parsedSnap.carrera || '',
                    dominio: resolvedTplName,
                    descripcion: parsedSnap.ObjetivoAsignatura || parsedSnap.Objetivo || '',
                    directorProyecto: parsedSnap.DocenteElaborador || parsedSnap.Docente || parsedSnap.Responsable || '',
                    codigo_asignatura: parsedSnap.CodigoAsignatura || parsedSnap.codigo_asignatura || '',
                    modalidad: parsedSnap.Modalidad || parsedSnap.modalidad || '',
                    semestre_nivel: parsedSnap.Nivel || parsedSnap.Semestre || parsedSnap.nivel || '',
                    horas_totales: Number(parsedSnap.TotalHorasAsignatura || 0),
                    creditos: Number(parsedSnap.Creditos || 0),
                    horas_docencia: Number(parsedSnap.HorasContactoDocente || 0),
                    horas_practica: Number(parsedSnap.HorasPracticoExperimental || 0),
                    horas_autonomo: Number(parsedSnap.HorasAutonomo || 0),
                    docente_elaborador: parsedSnap.DocenteElaborador || parsedSnap.Docente || parsedSnap.Responsable || '',
                    periodo: parsedSnap.Periodo || parsedSnap.periodo || directInstance.id_periodo || ''
                };

                setProject(genericDetail);
                loadPdf(instUuid, directInstance);
                await loadTemplateBlocks(instUuid, directInstance, code);
                return;
            }

            // 2. Fallback retrocompatible: projectUuid corresponde a un DocPea.Uuid clásico
            const [pea, instanceRes] = await Promise.all([
                getPeaByUuid(projectUuid),
                documentInstanceService.resolve({
                    templateCode: 'PEA_OFICIAL',
                    entityUuid: projectUuid
                }).catch(() => null)
            ]);
            setRawPea(pea);
            setIsPeaDocument(true);
            setTemplateCode('PEA_OFICIAL');
            setTemplateName('Programa de Estudio de la Asignatura (PEA)');
            setResolvedPeaUuid(pea?.uuid || projectUuid);
            const resolvedInstUuid = instanceRes?.uuid || (instanceRes as any)?.Uuid;
            setResolvedInstanceUuid(resolvedInstUuid);
            if (resolvedInstUuid) {
                const [capsRes, valRes] = await Promise.all([
                    documentPortfolioService.getCapabilities(resolvedInstUuid).catch(() => null),
                    documentPortfolioService.validateInstance(resolvedInstUuid).catch(() => null)
                ]);
                setCapabilities(capsRes);
                setValidationResult(valRes);
            }
            if (pea) {
                recordRecentSubjectOpen({
                    uuid: pea.uuid || projectUuid,
                    id_pea: (pea as any).id_pea || (pea as any).idPea,
                    id_asignacion: (pea as any).id_asignacion || (pea as any).idAsignacion
                });
            }

            const projectDetail: ProjectDetail = {
                uuid: pea.uuid,
                title: pea.nombreAsignatura || (pea as any).nombre_asignatura || '(Sin asignatura)',
                status: pea.estado || 'Borrador',
                presupuesto: 0,
                convocatoriaMontoMaximo: null,
                convocatoria: (pea as any).nombrePeriodo || (pea as any).nombre_periodo || pea.idPeriodo || '',
                linea: pea.nombreCarrera || (pea as any).nombre_carrera || '',
                carrera: pea.nombreCarrera || (pea as any).nombre_carrera || '',
                dominio: pea.unidadOrganizacion || (pea as any).unidad_organizacion || '',
                descripcion: pea.objetivoAsignatura || (pea as any).objetivo_asignatura || '',
                directorProyecto: pea.nombreDocenteElaborador || (pea as any).nombre_docente_elaborador || 'Docente Titular',
                codigo_asignatura: pea.codigoAsignatura || (pea as any).codigo_asignatura || '',
                modalidad: pea.modalidad || 'Presencial',
                semestre_nivel: pea.semestreNivel || (pea as any).semestre_nivel || '',
                horas_totales: pea.totalHorasAsignatura || (pea as any).total_horas_asignatura || 0,
                creditos: pea.creditos || 0,
                horas_docencia: pea.horasContactoDocente || (pea as any).horas_contacto_docente || 0,
                horas_practica: pea.horasPracticoExperimental || (pea as any).horas_practico_experimental || 0,
                horas_autonomo: pea.horasAutonomo || (pea as any).horas_autonomo || 0,
                docente_elaborador: pea.nombreDocenteElaborador || (pea as any).nombre_docente_elaborador || pea.idDocenteElaborador || (pea as any).id_docente_elaborador || '',
                periodo: (pea as any).nombrePeriodo || (pea as any).nombre_periodo || pea.idPeriodo || '',
                peaData: pea
            };

            setProject(projectDetail);
            loadPdf(projectUuid, instanceRes);
            await calculateMetrics(projectUuid, pea, instanceRes);
            await loadTemplateBlocks(projectUuid, instanceRes, 'PEA_OFICIAL');
        } catch (err) {
            console.error('[DOSIER] Error al cargar detalles de revisión documental:', err);
            addToastRef.current("Error", "No se pudo cargar el documento para revisión curricular.", "error");
        } finally {
            setLoading(false);
        }
    }, [projectUuid, loadPdf, calculateMetrics, loadTemplateBlocks]);

    useEffect(() => {
        loadProjectData();
    }, [loadProjectData]);

    // Cuadre normativo CES Art. 21
    const totalSumaHoras = (project?.horas_docencia || 0) + (project?.horas_practica || 0) + (project?.horas_autonomo || 0);
    const isHoursOk = project?.horas_totales ? totalSumaHoras === project.horas_totales : true;

    // ── GESTIÓN DE AVALES Y FIRMAS INSTITUCIONALES ──
    const handleAprobar = async (
        generalFeedback: string,
        password?: string,
        tipoFirma: 'DOSIER' | 'FirmaEC' = 'DOSIER',
        certificadoP12Base64?: string,
        contraseniaP12?: string
    ): Promise<boolean> => {
        if (!project || !projectUuid) return false;

        const rolFirmante = isVicerrector
            ? 'Vicerrector'
            : isCoordAcad
                ? 'CoordinadorAcademico'
                : 'CoordinadorCarrera';

        const rolEtiqueta = isVicerrector
            ? 'Aprobación Definitiva de Vicerrectorado'
            : isCoordAcad
                ? 'Aprobación de Coordinación Académica'
                : 'Aprobación de Coordinación de Carrera';

        setSubmitting(true);
        try {
            if (!isPeaDocument || !rawPea) {
                const targetInst = resolvedInstanceUuid || projectUuid;
                const nextState = capabilities?.siguiente_estado
                    || (isVicerrector || isAdmin ? 'Aprobado' : isCoordAcad ? 'RevisadoAcad' : 'RevisadoCoord');
                const res = await documentPortfolioService.transitionWorkflow(
                    targetInst,
                    nextState,
                    generalFeedback.trim() || `Emisión oficial de ${rolEtiqueta}.`
                );
                addToast(
                    "Aprobación Registrada Exitosamente",
                    `El documento avanzó a estado '${res.estado_nuevo || nextState}'.`,
                    "success"
                );
                window.dispatchEvent(new CustomEvent('dosier-projects-changed'));
                await loadProjectData();
                return true;
            }

            const peaTarget = resolvedPeaUuid || projectUuid;
            const resultado = await firmarPea(peaTarget, {
                password: password || undefined,
                rolFirmante: rolFirmante as any,
                tipoFirma,
                certificadoP12Base64,
                contraseniaP12,
                motivo: generalFeedback.trim() || `Emisión oficial de ${rolEtiqueta}. Pertinencia y diseño curricular conforme a normativa CES.`
            });

            addToast(
                "Aprobación Registrada Exitosamente",
                `Se registró la firma digital institucional (${resultado.firmaCode}). El PEA avanzó a estado '${resultado.estadoNuevo}'.`,
                "success"
            );

            window.dispatchEvent(new CustomEvent('dosier-projects-changed'));
            await loadProjectData();
            return true;
        } catch (err: any) {
            console.error('[DOSIER] Error al aprobar documento:', err);
            const msg = err.response?.data?.message || err.response?.data?.error || "No se pudo registrar la aprobación curricular.";
            addToast("Error al Registrar Aprobación", msg, "error");
            return false;
        } finally {
            setSubmitting(false);
        }
    };

    // ── DEVOLUCIÓN AL DOCENTE CON OBSERVACIONES (ESTADO: OBSERVADO) ──
    const handleDevolver = async (fechaLimite?: string): Promise<boolean> => {
        if (!project || !projectUuid) return false;

        const pendingSectionEntries = Object.entries(comments)
            .map(([sec, list]) => ({
                sec,
                pending: (list || []).filter((c) => c.status === 'Pendiente')
            }))
            .filter(({ pending }) => pending.length > 0);

        if (pendingSectionEntries.length === 0) {
            addToast(
                'Observaciones requeridas',
                'Registre al menos una observación por sección antes de devolver el PEA.',
                'warning'
            );
            return false;
        }

        setSubmitting(true);
        try {
            const sectionIssues = pendingSectionEntries
                .map(({ sec, pending }) => {
                    const label = FIELD_LABELS[sec] || sec;
                    return `• ${label}: ${pending.map((c) => c.text).join('; ')}`;
                })
                .join('\n');

            const plazoTexto = fechaLimite ? ` con plazo hasta ${fechaLimite}` : '';
            const motivoFull = `Correcciones requeridas${plazoTexto}:\n${sectionIssues}`;

            if (!isPeaDocument || !rawPea) {
                const targetInst = resolvedInstanceUuid || projectUuid;
                await documentPortfolioService.transitionWorkflow(targetInst, 'Observado', motivoFull);
            } else {
                const peaTarget = resolvedPeaUuid || projectUuid;
                await cambiarEstadoPea(peaTarget, 'Observado', undefined, motivoFull);
            }

            window.dispatchEvent(new CustomEvent('dosier-projects-changed'));
            addToast(
                "Documento Devuelto con Observaciones",
                "El estado ha cambiado a 'Observado'. El editor ha sido habilitado para que el docente subsane los requerimientos.",
                "warning"
            );

            await loadProjectData();
            return true;
        } catch (err: any) {
            console.error('[DOSIER] Error al devolver PEA:', err);
            const msg = err.response?.data?.message || err.response?.data?.error || "No se pudo actualizar el estado del PEA.";
            addToast("Error al Devolver", msg, "error");
            return false;
        } finally {
            setSubmitting(false);
        }
    };

    const updateDatosGenerales = useCallback(async (nuevosDatos: {
        modalidad?: string;
        unidadOrganizacion?: string;
        nivel?: string;
        creditos?: number;
        totalHoras?: number;
        horasCD?: number;
        horasAPE?: number;
        horasTA?: number;
    }): Promise<boolean> => {
        if (!projectUuid) return false;
        try {
            const instanceRes = await documentInstanceService.resolve({
                templateCode: 'PEA_OFICIAL',
                entityUuid: projectUuid
            });
            const instanceUuid = instanceRes?.uuid || (instanceRes as any)?.Uuid;
            if (!instanceUuid) throw new Error('No se pudo resolver la instancia oficial del PEA');

            const patchPayload: Record<string, any> = {};
            if (nuevosDatos.modalidad !== undefined) {
                patchPayload.Modalidad = nuevosDatos.modalidad;
                patchPayload.modalidad = nuevosDatos.modalidad;
            }
            if (nuevosDatos.unidadOrganizacion !== undefined) {
                patchPayload.UnidadOrganizacion = nuevosDatos.unidadOrganizacion;
                patchPayload.unidad_organizacion = nuevosDatos.unidadOrganizacion;
            }
            if (nuevosDatos.nivel !== undefined) {
                patchPayload.Nivel = nuevosDatos.nivel;
                patchPayload.nivel = nuevosDatos.nivel;
            }
            if (nuevosDatos.creditos !== undefined) {
                patchPayload.Creditos = nuevosDatos.creditos;
                patchPayload.creditos = nuevosDatos.creditos;
            }
            if (nuevosDatos.totalHoras !== undefined) {
                patchPayload.TotalHorasAsignatura = nuevosDatos.totalHoras;
                patchPayload.total_horas_asignatura = nuevosDatos.totalHoras;
            }
            if (nuevosDatos.horasCD !== undefined) {
                patchPayload.HorasContactoDocente = nuevosDatos.horasCD;
                patchPayload.horas_contacto_docente = nuevosDatos.horasCD;
            }
            if (nuevosDatos.horasAPE !== undefined) {
                patchPayload.HorasPracticoExperimental = nuevosDatos.horasAPE;
                patchPayload.horas_practico_experimental = nuevosDatos.horasAPE;
            }
            if (nuevosDatos.horasTA !== undefined) {
                patchPayload.HorasAutonomo = nuevosDatos.horasTA;
                patchPayload.horas_autonomo = nuevosDatos.horasTA;
            }

            await documentInstanceService.updateMetadata(instanceUuid, patchPayload);

            setDocSnapshot((prev: any) => ({
                ...prev,
                ...patchPayload
            }));

            setProject((prev: any) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    modalidad: nuevosDatos.modalidad ?? prev.modalidad,
                    semestre_nivel: nuevosDatos.nivel ?? prev.semestre_nivel,
                    creditos: nuevosDatos.creditos ?? prev.creditos,
                    horas_totales: nuevosDatos.totalHoras ?? prev.horas_totales,
                    horas_docencia: nuevosDatos.horasCD ?? prev.horas_docencia,
                    horas_practica: nuevosDatos.horasAPE ?? prev.horas_practica,
                    horas_autonomo: nuevosDatos.horasTA ?? prev.horas_autonomo
                };
            });

            loadPdf(projectUuid);
            curriculumProjectService.recordEvent(
                projectUuid,
                'Actualización de datos generales',
                `Distribución horaria: ${nuevosDatos.horasCD ?? 0}h CD, ${nuevosDatos.horasAPE ?? 0}h APE, ${nuevosDatos.horasTA ?? 0}h Autónomo`
            );
            addToast('Datos Generales Actualizados', 'Los cambios en los metadatos y distribución horaria fueron guardados.', 'success');
            return true;
        } catch (err: any) {
            console.error('[DOSIER] Error al actualizar datos generales del PEA:', err);
            const msg = err.response?.data?.message || err.message || 'No se pudieron guardar las modificaciones en los datos generales.';
            addToast('Error al Guardar', msg, 'error');
            return false;
        }
    }, [projectUuid, loadPdf, addToast]);

    const updateSectionSnapshot = useCallback(async (
        patchPayload: Record<string, any>,
        successTitle: string = 'Sección Actualizada',
        successMsg: string = 'Los cambios fueron guardados exitosamente.'
    ): Promise<boolean> => {
        if (!projectUuid) return false;
        try {
            const instanceRes = await documentInstanceService.resolve({
                templateCode: 'PEA_OFICIAL',
                entityUuid: projectUuid
            });
            const instanceUuid = instanceRes?.uuid || (instanceRes as any)?.Uuid;
            if (!instanceUuid) throw new Error('No se pudo resolver la instancia oficial del PEA');

            await documentInstanceService.updateMetadata(instanceUuid, patchPayload);

            setDocSnapshot((prev: any) => ({
                ...prev,
                ...patchPayload
            }));

            loadPdf(projectUuid);
            curriculumProjectService.recordEvent(
                projectUuid,
                'Actualización de contenido',
                successTitle
            );
            addToast(successTitle, successMsg, 'success');
            return true;
        } catch (err: any) {
            console.error('[DOSIER] Error al actualizar sección del PEA:', err);
            const msg = err.response?.data?.message || err.message || 'No se pudieron guardar las modificaciones en la sección.';
            addToast('Error al Guardar', msg, 'error');
            return false;
        }
    }, [projectUuid, loadPdf, addToast]);

    return {
        project,
        rawPea,
        resolvedInstanceUuid,
        resolvedPeaUuid,
        templateCode,
        templateName,
        isPeaDocument,
        capabilities,
        validationResult,
        investigadores: [],
        loading,
        submitting,
        pdfUrl,
        loadingPdf,
        docSnapshot,
        templateBlocks,
        templateSections,
        isHoursOk,
        teachersWithExceedingHours: [],
        handleAprobar,
        handleDevolver,
        updateDatosGenerales,
        updateSectionSnapshot,
        reloadProject: loadProjectData
    };
};
