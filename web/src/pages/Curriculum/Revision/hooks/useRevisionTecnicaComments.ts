import { useState, useEffect, useRef, useCallback } from 'react';
import type { SectionComment } from '../types/revisionTecnicaTypes';
import {
    getObservacionesPea,
    agregarObservacionPea,
    eliminarObservacionPea,
    type PeaObservacionDto
} from '../../../../services/peaService';
import { documentPortfolioService } from '../../../../services/documentPortfolioService';
import { useAuth } from '../../../../api/AuthContext';

interface UseRevisionTecnicaCommentsParams {
    projectUuid: string | undefined;
    instanceUuid?: string;
    isPeaDocument?: boolean;
    activeCommentField: string;
    addToast: (title: string, message: string, type?: 'success' | 'error' | 'warning' | 'info' | 'default', url?: string, onUndo?: () => void | Promise<void>) => void;
}

export const useRevisionTecnicaComments = ({
    projectUuid,
    instanceUuid,
    isPeaDocument = true,
    activeCommentField,
    addToast
}: UseRevisionTecnicaCommentsParams) => {
    const { isAdmin, isCoordCarrera, isCoordAcad, isVicerrector } = useAuth();
    const [comments, setComments] = useState<Record<string, SectionComment[]>>({});
    const [contextualInput, setContextualInput] = useState('');
    const [isListening, setIsListening] = useState(false);
    const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
    const [loadingComments, setLoadingComments] = useState(false);

    const prevActiveFieldRef = useRef(activeCommentField);

    useEffect(() => {
        const fieldChanged = prevActiveFieldRef.current !== activeCommentField;
        if (fieldChanged) {
            setEditingCommentId(null);
            setContextualInput('');
            prevActiveFieldRef.current = activeCommentField;
        }
    }, [activeCommentField]);

    // Cargar observaciones oficiales (doc_pea_observaciones para PEA o doc_documento_observaciones para multi-documento)
    const loadObservations = useCallback(async () => {
        const targetId = isPeaDocument ? projectUuid : (instanceUuid || projectUuid);
        if (!targetId) return;
        setLoadingComments(true);
        try {
            const grouped: Record<string, SectionComment[]> = {};

            if (isPeaDocument && projectUuid) {
                const list: PeaObservacionDto[] = await getObservacionesPea(projectUuid);
                list.forEach(obs => {
                    const raw = obs as any;
                    const key = raw.seccion_afectada || obs.seccionAfectada || 'General';
                    if (!grouped[key]) grouped[key] = [];
                    grouped[key].push({
                        id: raw.id_observacion ?? obs.idObservacion,
                        uuid: raw.uuid ?? obs.uuid,
                        status: raw.estado ?? obs.estado,
                        text: raw.texto_observacion ?? obs.textoObservacion,
                        creadoEn: raw.fecha_observacion ?? obs.fechaObservacion,
                        nombreUsuario: raw.nombre_observador || obs.nombreObservador || raw.rol_observador || obs.rolObservador || 'Revisor Curricular',
                        rolObservador: raw.rol_observador || obs.rolObservador,
                        seccionAfectada: key,
                        respuestaDocente: raw.respuesta_docente || obs.respuestaDocente,
                        fechaResolucion: raw.fecha_resolucion || obs.fechaResolucion
                    });
                });
            } else {
                const list = await documentPortfolioService.getObservaciones(targetId);
                list.forEach(obs => {
                    const key = obs.seccion || 'General';
                    if (!grouped[key]) grouped[key] = [];
                    grouped[key].push({
                        id: obs.id_observacion,
                        uuid: obs.uuid,
                        status: obs.estado || 'Pendiente',
                        text: obs.descripcion,
                        creadoEn: obs.fecha_creacion,
                        nombreUsuario: obs.nombre_autor || obs.rol_autor || 'Revisor Curricular',
                        rolObservador: obs.rol_autor || undefined,
                        seccionAfectada: key,
                        respuestaDocente: obs.respuesta_docente || undefined,
                        fechaResolucion: obs.fecha_subsanacion || undefined
                    });
                });
            }

            setComments(grouped);
        } catch (err) {
            console.error('[DOSIER] Error al cargar observaciones del documento:', err);
        } finally {
            setLoadingComments(false);
        }
    }, [projectUuid, instanceUuid, isPeaDocument]);

    useEffect(() => {
        loadObservations();
    }, [loadObservations]);

    const removeCommentLocal = async (section: string, id: number) => {
        try {
            if (isPeaDocument) {
                await eliminarObservacionPea(id);
            } else {
                const targetId = instanceUuid || projectUuid;
                if (!targetId) return;
                await documentPortfolioService.deleteObservacion(targetId, id);
            }
            setComments(prev => {
                const current = prev[section] || [];
                const updatedList = current.filter(c => c.id !== id);
                return {
                    ...prev,
                    [section]: updatedList
                };
            });
            addToast("Observación Eliminada", "La observación ha sido retirada del expediente curricular.", "info");
        } catch (err: any) {
            console.error('[DOSIER] Error al eliminar observación:', err);
            addToast("Error", err.response?.data?.message || "No se pudo eliminar la observación.", "error");
        }
    };

    const saveCommentForSection = async (
        section: string,
        text: string,
        options?: { silentToast?: boolean }
    ) => {
        const targetId = isPeaDocument ? projectUuid : (instanceUuid || projectUuid);
        if (!text.trim() || !targetId) return;

        const rolObservador = isVicerrector
            ? 'Vicerrector'
            : isCoordAcad
                ? 'CoordinadorAcademico'
                : isCoordCarrera
                    ? 'CoordinadorCarrera'
                    : isAdmin
                        ? 'Administrador'
                        : 'CoordinadorCarrera';

        try {
            let newComment: SectionComment;

            if (isPeaDocument && projectUuid) {
                const nuevaObs = await agregarObservacionPea(projectUuid, {
                    rolObservador,
                    seccionAfectada: section,
                    texto: text.trim()
                });

                const raw = nuevaObs as any;
                newComment = {
                    id: raw.id_observacion ?? nuevaObs.idObservacion,
                    uuid: raw.uuid ?? nuevaObs.uuid,
                    status: raw.estado ?? nuevaObs.estado,
                    text: raw.texto_observacion ?? nuevaObs.textoObservacion,
                    creadoEn: raw.fecha_observacion ?? nuevaObs.fechaObservacion,
                    nombreUsuario: raw.nombre_observador || nuevaObs.nombreObservador || rolObservador,
                    rolObservador: raw.rol_observador || nuevaObs.rolObservador || rolObservador,
                    seccionAfectada: raw.seccion_afectada || nuevaObs.seccionAfectada || section,
                    respuestaDocente: raw.respuesta_docente || nuevaObs.respuestaDocente
                };
            } else {
                const nuevaObs = await documentPortfolioService.addObservacion(targetId, section, text.trim());
                newComment = {
                    id: nuevaObs.id_observacion,
                    uuid: nuevaObs.uuid,
                    status: nuevaObs.estado || 'Pendiente',
                    text: nuevaObs.descripcion,
                    creadoEn: nuevaObs.fecha_creacion,
                    nombreUsuario: nuevaObs.nombre_autor || nuevaObs.rol_autor || rolObservador,
                    rolObservador: nuevaObs.rol_autor || rolObservador,
                    seccionAfectada: nuevaObs.seccion || section,
                    respuestaDocente: nuevaObs.respuesta_docente || undefined
                };
            }

            setComments(prev => {
                const current = prev[section] || [];
                return {
                    ...prev,
                    [section]: [...current, newComment]
                };
            });

            if (!options?.silentToast) {
                addToast(
                    "Observación Registrada",
                    `Se ha guardado la observación técnica para ${section}.`,
                    "success"
                );
            }
        } catch (err: any) {
            console.error('[DOSIER] Error al registrar observación:', err);
            addToast("Error", err.response?.data?.message || "No se pudo guardar la observación en el servidor.", "error");
            throw err;
        }
    };

    const saveContextualComment = async () => {
        if (!contextualInput.trim() || !projectUuid) return;
        await saveCommentForSection(activeCommentField, contextualInput);
        setContextualInput('');
        setEditingCommentId(null);
    };

    const handleStartListening = (onTranscript?: (text: string) => void) => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            addToast("Reconocimiento de voz no soportado", "Su navegador no es compatible con el dictado por voz.", "warning");
            return;
        }

        try {
            const recognition = new SpeechRecognition();
            recognition.continuous = false;
            recognition.lang = 'es-EC';
            recognition.interimResults = false;

            recognition.onstart = () => {
                setIsListening(true);
            };

            recognition.onerror = (e: any) => {
                console.error("Speech recognition error:", e);
                setIsListening(false);
                if (e.error === 'not-allowed') {
                    addToast("Permiso denegado", "Habilite el acceso al micrófono en su navegador.", "warning");
                } else if (e.error === 'no-speech') {
                    addToast("Sin audio", "No se detectó voz. Intente hablar más cerca del micrófono.", "info");
                } else {
                    addToast("Error de dictado", "No se pudo procesar el audio.", "error");
                }
            };

            recognition.onend = () => {
                setIsListening(false);
            };

            recognition.onresult = (event: any) => {
                const transcript = event.results[0][0].transcript;
                if (transcript) {
                    if (onTranscript) {
                        onTranscript(transcript);
                    } else {
                        setContextualInput(prev => prev ? `${prev} ${transcript}` : transcript);
                    }
                    addToast("Audio transcrito", "Se ha insertado la nota de voz en las observaciones.", "success");
                }
            };

            recognition.start();
        } catch (err) {
            console.error(err);
            setIsListening(false);
        }
    };

    return {
        comments,
        setComments,
        contextualInput,
        setContextualInput,
        isListening,
        editingCommentId,
        setEditingCommentId,
        loadingComments,
        removeCommentLocal,
        saveContextualComment,
        saveCommentForSection,
        handleStartListening,
        reloadObservations: loadObservations
    };
};
