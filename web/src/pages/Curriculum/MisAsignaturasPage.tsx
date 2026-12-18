import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    AlertCircle,
    Search,
    Loader2
} from 'lucide-react';
import { PageHeader } from '../../components/Common/PageHeader';
import { PageContainer } from '../../components/Common/PageContainer';
import { SurfaceCard } from '../../components/Common/SurfaceCard';
import { GeistSelect } from '../../components/Common/GeistSelect';
import { ScopeDocumentsPanel } from './components/ScopeDocumentsPanel';
import { PeriodoSelect } from '../../components/Common/PeriodoSelect';
import { useNotifications } from '../../api/NotificationsContext';
import { useAuth } from '../../api/AuthContext';
import { getMisMaterias } from '../../services/docenteAsignaturasService';
import type { DocenteAsignaturaDto } from '../../services/docenteAsignaturasService';
import { usePeriodosAcademicos } from '../../hooks/usePeriodosAcademicos';
import { crearPeaDesdeAsignacion, getPeasOtrosDocentes, solicitarColaboracion, cancelarSolicitudColaboracion } from '../../services/peaService';
import type { PeaBandejaItemDto } from '../../services/peaService';
import { configuracionService } from '../../services/configuracionService';
import {
    documentPortfolioService,
    type DocumentColaboracionInvitacion
} from '../../services/documentPortfolioService';
import { buildWorkspacePath } from '../../core/documents/templateUrl';
import { cleanTemplateTitle } from './Expediente/expedienteUtils';
import { SolicitarColaboracionModal } from './components/SolicitarColaboracionModal';
import { CancelarColaboracionModal } from './components/CancelarColaboracionModal';
import {
    recordRecentSubjectOpen,
    sortSubjectsByRecentOpen,
    sortOtherPeasIntelligently
} from '../../utils/recentSubjectStorage';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import { isPeaAprobadoParaRol } from './utils/peaStatusWorkflow';
import {
    extractSemesterOptions,
    groupItemsBySemester,
    matchesSemesterFilter,
    normalizeSemesterInfo
} from './utils/semesterGrouping';
import { SemesterSectionList } from './components/SemesterSectionGroup';

const formatModalidad = (mod?: string, idModalidad?: number): string => {
    if (mod && mod.trim()) {
        const clean = mod.trim();
        const lower = clean.toLowerCase();
        if (lower.includes('linea') || lower.includes('línea') || lower.includes('virtual') || lower.includes('online')) {
            return 'En línea';
        }
        if (lower.includes('semipresencial')) {
            return 'Semipresencial';
        }
        if (lower.includes('hibrid') || lower.includes('híbrid')) {
            return 'Híbrida';
        }
        if (lower.includes('presencial')) {
            return 'Presencial';
        }
        return clean;
    }
    if (idModalidad === 2 || idModalidad === 3) {
        return 'En línea';
    }
    return 'Presencial';
};

export const MisAsignaturasPage: React.FC = () => {
    const navigate = useNavigate();
    const { addToast } = useNotifications();
    const { isVicerrector, activeRole, isAdmin } = useAuth();

    const effectiveRole = activeRole || (
        isAdmin ? 'dosier_admin' :
        isVicerrector ? 'dosier_vicerrector' : ''
    );
    const isVicerrectorMode = effectiveRole === 'dosier_vicerrector' || (isVicerrector && effectiveRole !== 'dosier_admin');

    useEffect(() => {
        if (isVicerrectorMode) {
            navigate('/documentacion', { replace: true });
        }
    }, [isVicerrectorMode, navigate]);

    const [searchParams, setSearchParams] = useSearchParams();
    const tabParam = searchParams.get('tab');
    const [vistaActiva, setVistaActiva] = useState<'mis_asignaturas' | 'gestion_docente' | 'otros_docentes'>(() => {
        if (tabParam === 'otros-docentes' || tabParam === 'otros_docentes') return 'otros_docentes';
        if (tabParam === 'gestion-docente' || tabParam === 'gestion_docente') return 'gestion_docente';
        return 'mis_asignaturas';
    });

    // Sincronizar estado si cambia el query param en la URL (por navegación Atrás/Adelante)
    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab === 'otros-docentes' || tab === 'otros_docentes') {
            setVistaActiva('otros_docentes');
        } else if (tab === 'gestion-docente' || tab === 'gestion_docente') {
            setVistaActiva('gestion_docente');
        } else {
            setVistaActiva('mis_asignaturas');
        }
    }, [searchParams]);

    const handleTabChange = useCallback((nuevaVista: 'mis_asignaturas' | 'gestion_docente' | 'otros_docentes') => {
        setVistaActiva(nuevaVista);
        if (nuevaVista !== 'otros_docentes') {
            setFilterDocente('todos');
        }
        const newParams = new URLSearchParams(searchParams);
        if (nuevaVista === 'otros_docentes') {
            newParams.set('tab', 'otros-docentes');
        } else if (nuevaVista === 'gestion_docente') {
            newParams.set('tab', 'gestion-docente');
        } else {
            newParams.delete('tab');
        }
        setSearchParams(newParams, { replace: true });
    }, [searchParams, setSearchParams]);

    const { periodos, periodoActivo, loading: loadingPeriodos } = usePeriodosAcademicos();
    const [materias, setMaterias] = useState<DocenteAsignaturaDto[]>([]);
    const [otrosPeas, setOtrosPeas] = useState<PeaBandejaItemDto[]>([]);
    const [invitacionesDoc, setInvitacionesDoc] = useState<DocumentColaboracionInvitacion[]>([]);
    const [colaboracionesActivas, setColaboracionesActivas] = useState<DocumentColaboracionInvitacion[]>([]);
    const [showDirectorioOtros, setShowDirectorioOtros] = useState<boolean>(false);
    const [respondingInvId, setRespondingInvId] = useState<number | null>(null);
    const [selectedPeriodo, setSelectedPeriodo] = useState<string>('');
    const esPeriodoHistorico = Boolean(
        selectedPeriodo &&
        periodoActivo?.id_periodo &&
        selectedPeriodo.trim().toUpperCase() !== periodoActivo.id_periodo.trim().toUpperCase()
    );
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadingOtros, setLoadingOtros] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [recentsVersion, setRecentsVersion] = useState(0);

    // Filtros
    const [search, setSearch] = useState('');
    const [filterEstado, setFilterEstado] = useState<string>('todos');
    const [filterCarrera, setFilterCarrera] = useState<string>('todas');
    const [filterModalidad, setFilterModalidad] = useState<string>('todas');
    const [filterSemestre, setFilterSemestre] = useState<string>('todos');
    const [filterDocente, setFilterDocente] = useState<string>('todos');

    // Catálogo de estados dinámicos desde la BD (tabla doc_config_workflow)
    const [workflowEstados, setWorkflowEstados] = useState<Array<{ estado: string; etiqueta?: string; color?: string }>>([]);
    const [hasGestionDocenteTemplates, setHasGestionDocenteTemplates] = useState<boolean>(false);

    useEffect(() => {
        let mounted = true;
        documentPortfolioService.getTemplateCatalog('DOCENTE')
            .then(list => {
                if (!mounted) return;
                const hasTemplates = Array.isArray(list) && list.length > 0;
                setHasGestionDocenteTemplates(hasTemplates);
                if (!hasTemplates) {
                    setVistaActiva(prev => (prev === 'gestion_docente' ? 'mis_asignaturas' : prev));
                }
            })
            .catch(() => {
                if (mounted) setHasGestionDocenteTemplates(false);
            });
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        configuracionService.getWorkflowEstados()
            .then(data => {
                if (Array.isArray(data)) {
                    setWorkflowEstados(data);
                }
            })
            .catch(err => {
                console.warn('[DOSIER] No se pudieron cargar estados del workflow desde BD:', err);
            });
    }, []);

    // Estado transaccional por asignación
    const [creatingPeaId, setCreatingPeaId] = useState<number | null>(null);
    const [requestingColabId, setRequestingColabId] = useState<number | null>(null);
    const [colabModalPea, setColabModalPea] = useState<PeaBandejaItemDto | null>(null);
    const [cancelarModalPea, setCancelarModalPea] = useState<PeaBandejaItemDto | null>(null);
    const [isCanceling, setIsCanceling] = useState<boolean>(false);

    const recargarMaterias = useCallback(async (periodoId: string, silent = false) => {
        if (!periodoId) return;
        if (!silent) setRefreshing(true);
        try {
            const [misMaterias, otros, invs, colabsActivas] = await Promise.all([
                getMisMaterias(periodoId).catch(() => []),
                getPeasOtrosDocentes({ idPeriodo: periodoId }).catch(() => []),
                documentPortfolioService.getMisInvitacionesColaboracion().catch(() => []),
                documentPortfolioService.getMisColaboracionesActivas().catch(() => [])
            ]);
            setMaterias(misMaterias);
            setOtrosPeas(otros);
            setInvitacionesDoc(invs);
            setColaboracionesActivas(colabsActivas);
            setError(null);
        } catch (err: unknown) {
            console.error('[DOSIER] Error al actualizar materias:', err);
            if (!silent) {
                setError('Error al actualizar las asignaturas del período seleccionado.');
            }
        } finally {
            if (!silent) setRefreshing(false);
        }
    }, []);

    const cargarDatosPeriodo = useCallback(async (targetPeriodo: string) => {
        setLoading(true);
        setError(null);
        try {
            if (targetPeriodo) {
                const [misMaterias, otros, invs, colabsActivas] = await Promise.all([
                    getMisMaterias(targetPeriodo).catch(() => []),
                    getPeasOtrosDocentes({ idPeriodo: targetPeriodo }).catch(() => []),
                    documentPortfolioService.getMisInvitacionesColaboracion().catch(() => []),
                    documentPortfolioService.getMisColaboracionesActivas().catch(() => [])
                ]);
                setMaterias(misMaterias);
                setOtrosPeas(otros);
                setInvitacionesDoc(invs);
                setColaboracionesActivas(colabsActivas);
            } else {
                setMaterias([]);
                setOtrosPeas([]);
                setColaboracionesActivas([]);
            }
        } catch (err: unknown) {
            console.error('[DOSIER] Error al cargar materias:', err);
            setError('No se pudo cargar la información curricular institucional. Verifique la conexión con el servidor.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (loadingPeriodos) return;
        const initialPeriod = selectedPeriodo || periodoActivo?.id_periodo || '';
        if (initialPeriod && !selectedPeriodo) {
            setSelectedPeriodo(initialPeriod);
        }
        cargarDatosPeriodo(initialPeriod);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadingPeriodos, periodoActivo, cargarDatosPeriodo]);

    // Sincronización continua en tiempo real (SignalR, visibilidad de pestaña y heartbeat pasivo)
    useRealtimeSync({
        onSync: () => {
            if (selectedPeriodo) {
                recargarMaterias(selectedPeriodo, true);
            }
        },
        events: ['dosier-projects-changed']
    });

    // 4. Sincronización del orden de asignaturas recientemente abiertas
    useEffect(() => {
        const handleRecentsChanged = () => {
            setRecentsVersion(v => v + 1);
        };

        window.addEventListener('dosier-recents-updated', handleRecentsChanged);
        window.addEventListener('dosier-project-preferences-changed', handleRecentsChanged);

        return () => {
            window.removeEventListener('dosier-recents-updated', handleRecentsChanged);
            window.removeEventListener('dosier-project-preferences-changed', handleRecentsChanged);
        };
    }, []);

    const handlePeriodoChange = async (newPeriodoId: string | number) => {
        const idStr = String(newPeriodoId);
        setSelectedPeriodo(idStr);
        await recargarMaterias(idStr, false);
    };

    const handleCrearPea = async (asignacion: DocenteAsignaturaDto) => {
        recordRecentSubjectOpen(asignacion);
        setCreatingPeaId(asignacion.id_asignacion);
        try {
            const nuevoPea = await crearPeaDesdeAsignacion(asignacion.id_asignacion);
            if (nuevoPea) {
                recordRecentSubjectOpen({
                    id_asignacion: asignacion.id_asignacion,
                    uuid_pea: nuevoPea.uuid,
                    id_pea: nuevoPea.idPea || (nuevoPea as { id_pea?: number }).id_pea
                });
            }
            addToast(
                'PEA Inicializado',
                `Se ha creado el Programa de Estudio de la Asignatura para "${asignacion.nombre_asignatura}".`,
                'success'
            );

            // Notificar a todos los escuchas que el estado de los proyectos curriculares ha cambiado
            window.dispatchEvent(new CustomEvent('dosier-projects-changed'));

            // Redirigir al workspace con el UUID o ID del PEA oficial preservando la ruta de mis-proyectos
            const targetUuid = nuevoPea.uuid || String(nuevoPea.idPea || (nuevoPea as { id_pea?: number | string }).id_pea);
            navigate(`/documentacion/mis-proyectos/workspace/pea-oficial/${targetUuid}?edit=pea-oficial`);
        } catch (err: unknown) {
            console.error('[DOSIER] Error al inicializar PEA:', err);
            const message = err && typeof err === 'object' && 'response' in err
                ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            addToast(
                'Error al Iniciar PEA',
                message || 'No se pudo inicializar el PEA desde la asignación institucional.',
                'error'
            );
        } finally {
            setCreatingPeaId(null);
        }
    };

    const handleContinuarPea = (asignacion: DocenteAsignaturaDto) => {
        recordRecentSubjectOpen(asignacion);
        const targetUuid = asignacion.uuid_pea || String(asignacion.id_pea);
        navigate(`/documentacion/mis-proyectos/workspace/pea-oficial/${targetUuid}?edit=pea-oficial`);
    };

    const handleSolicitarColaborar = (pea: PeaBandejaItemDto) => {
        setColabModalPea(pea);
    };

    const ejecutarSolicitudColaborar = async (pea: PeaBandejaItemDto, motivo?: string) => {
        if (!pea.id_asignacion) {
            addToast('Error', 'La asignatura no cuenta con un código de asignación válido.', 'error');
            return;
        }

        setRequestingColabId(pea.id_asignacion);
        try {
            const res = await solicitarColaboracion({
                idAsignacion: pea.id_asignacion,
                idPea: pea.id_pea && pea.id_pea > 0 ? pea.id_pea : undefined,
                uuidPea: pea.uuid || undefined,
                motivo
            });

            setOtrosPeas(prev => prev.map(p => {
                if (p.id_asignacion === pea.id_asignacion) {
                    return {
                        ...p,
                        estado_colaboracion: 'Pendiente',
                        uuid_colaboracion: res.uuid
                    };
                }
                return p;
            }));

            addToast(
                'Solicitud Enviada',
                `Se notificó en el sistema y por correo al docente titular (${pea.nombre_docente_elaborador || 'Docente'}) para autorizar su colaboración en "${pea.nombre_asignatura}".`,
                'success'
            );
        } catch (err: unknown) {
            console.error('[DOSIER] Error al solicitar colaboración:', err);
            const message = err && typeof err === 'object' && 'response' in err
                ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            addToast(
                'Error al Enviar Solicitud',
                message || 'No se pudo enviar la solicitud de colaboración al docente titular.',
                'error'
            );
        } finally {
            setRequestingColabId(null);
        }
    };

    const handleEjecutarCancelarColaboracion = async () => {
        if (!cancelarModalPea) return;
        const targetId = cancelarModalPea.uuid || String(cancelarModalPea.id_asignacion || cancelarModalPea.id_pea);
        setIsCanceling(true);
        try {
            await cancelarSolicitudColaboracion(targetId);
            setOtrosPeas(prev => prev.map(p => {
                if (p.id_asignacion === cancelarModalPea.id_asignacion) {
                    return {
                        ...p,
                        estado_colaboracion: undefined,
                        uuid_colaboracion: undefined
                    };
                }
                return p;
            }));
            addToast(
                'Solicitud Retirada',
                `Se ha cancelado la solicitud de colaboración para "${cancelarModalPea.nombre_asignatura}".`,
                'info'
            );
            setCancelarModalPea(null);
        } catch (err: unknown) {
            console.error('[DOSIER] Error al cancelar colaboración:', err);
            const message = err && typeof err === 'object' && 'response' in err
                ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            addToast('Error', message || 'No se pudo retirar la solicitud de colaboración.', 'error');
        } finally {
            setIsCanceling(false);
        }
    };

    const handleResponderInvitacionDoc = async (inv: DocumentColaboracionInvitacion, aceptar: boolean) => {
        if (respondingInvId !== null) return;
        setRespondingInvId(inv.id_colaborador);
        try {
            await documentPortfolioService.respondColaboracion(inv.instance_uuid, aceptar);
            setInvitacionesDoc(prev => prev.filter(i => i.id_colaborador !== inv.id_colaborador));
            addToast(
                aceptar ? 'Colaboración aceptada' : 'Invitación rechazada',
                aceptar
                    ? `Ahora puedes colaborar en "${cleanTemplateTitle(inv.template_name)}".`
                    : `Se rechazó la invitación para "${cleanTemplateTitle(inv.template_name)}".`,
                aceptar ? 'success' : 'info'
            );
            if (aceptar) {
                setColaboracionesActivas(prev => [
                    { ...inv, estado_invitacion: 'Aceptado' },
                    ...prev.filter(c => c.instance_uuid !== inv.instance_uuid)
                ]);
                navigate(
                    buildWorkspacePath(
                        inv.template_code,
                        inv.instance_uuid,
                        inv.id_expediente ? `?expediente=${inv.id_expediente}` : '',
                        '/documentacion/mis-proyectos?tab=otros-docentes'
                    )
                );
            }
        } catch {
            addToast('Error', 'No se pudo procesar la respuesta a la invitación.', 'error');
        } finally {
            setRespondingInvId(null);
        }
    };

    const handleColaborarPea = async (pea: PeaBandejaItemDto) => {
        // Priorizar el Expediente multi-documento de la asignatura (PEA, Plan Analítico, Proyecto, Tutorías, Acompañamiento)
        if (pea.id_expediente) {
            recordRecentSubjectOpen({
                id_asignacion: pea.id_asignacion || pea.id_pea,
                uuid_pea: pea.uuid,
                id_pea: pea.id_pea
            });
            navigate(`/documentacion/expediente/${pea.id_expediente}`);
            return;
        }

        if (pea.id_pea && pea.id_pea > 0 && pea.uuid) {
            recordRecentSubjectOpen({
                id_asignacion: pea.id_asignacion || pea.id_pea,
                uuid_pea: pea.uuid,
                id_pea: pea.id_pea
            });
            navigate(`/documentacion/mis-proyectos/workspace/pea-oficial/${pea.uuid}?edit=pea-oficial`);
            return;
        }

        // Si la materia aún está NoIniciada, instanciar su PEA oficial desde la asignación de SIGAFI
        if (pea.id_asignacion) {
            setCreatingPeaId(pea.id_asignacion);
            try {
                const nuevoPea = await crearPeaDesdeAsignacion(pea.id_asignacion);
                if (nuevoPea) {
                    recordRecentSubjectOpen({
                        id_asignacion: pea.id_asignacion,
                        uuid_pea: nuevoPea.uuid,
                        id_pea: nuevoPea.idPea || (nuevoPea as { id_pea?: number }).id_pea
                    });
                }
                addToast(
                    'PEA Inicializado',
                    `Se ha generado el espacio de trabajo para "${pea.nombre_asignatura}" asignada al docente titular ${pea.nombre_docente_elaborador || ''}.`,
                    'success'
                );
                window.dispatchEvent(new CustomEvent('dosier-projects-changed'));
                const targetUuid = nuevoPea.uuid || String(nuevoPea.idPea || (nuevoPea as { id_pea?: number | string }).id_pea);
                navigate(`/documentacion/mis-proyectos/workspace/pea-oficial/${targetUuid}?edit=pea-oficial`);
            } catch (err: unknown) {
                console.error('[DOSIER] Error al inicializar PEA colegiado:', err);
                const message = err && typeof err === 'object' && 'response' in err
                    ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                    : undefined;
                addToast(
                    'Error al Iniciar PEA',
                    message || 'No se pudo inicializar el PEA desde la asignación institucional.',
                    'error'
                );
            } finally {
                setCreatingPeaId(null);
            }
        }
    };

    // Diccionario dinámico de etiquetas institucionales con fallback a doc_config_workflow
    const getEstadoLabel = useCallback((estado: string): string => {
        if (!estado) return 'Desconocido';

        // 1. Buscar coincidencia en la tabla doc_config_workflow de la BD
        const dbMatch = workflowEstados.find(
            w => w.estado?.toLowerCase() === estado.toLowerCase()
        );
        if (dbMatch?.etiqueta) return dbMatch.etiqueta;

        // 2. Diccionario normativo institucional oficial (Portafolio multi-documento + workflow)
        const labels: Record<string, string> = {
            'SinIniciar': 'Sin iniciar',
            'NoIniciado': 'Sin iniciar',
            'EnProgreso': 'En progreso',
            'Borrador': 'Borrador',
            'EnRevision': 'En revisión',
            'Observado': 'Con observaciones',
            'Corregido': 'Corregido',
            'RevisadoCoord': 'Aval de carrera',
            'RevisadoAcad': 'Aval académico',
            'Aprobado': 'Aprobado',
            'Publicado': 'Publicado',
            'Rechazado': 'Rechazado',
            'NoAplica': 'Acompañamiento'
        };
        return labels[estado] || estado;
    }, [workflowEstados]);

    const getPortfolioStatus = useCallback((m: DocenteAsignaturaDto): string => {
        if (m.estado_portafolio) return m.estado_portafolio;
        if (m.es_extracurricular || m.estado_pea === 'NoAplica') return 'NoAplica';
        return m.estado_pea || 'SinIniciar';
    }, []);

    // Conjunto de carreras en las que el docente tiene carga académica asignada
    const carrerasPropiasDocente = useMemo(() => {
        const set = new Set<string>();
        materias.forEach(m => {
            if (m.nombre_carrera) set.add(m.nombre_carrera.trim());
        });
        return set;
    }, [materias]);

    // Lista única de carreras para filtro combinando materias propias y de otros docentes
    const carrerasDisponibles = useMemo(() => {
        const unique = new Set<string>();
        materias.forEach(m => {
            if (m.nombre_carrera) unique.add(m.nombre_carrera);
        });
        otrosPeas.forEach(p => {
            if (p.nombre_carrera) unique.add(p.nombre_carrera);
        });
        return Array.from(unique).sort();
    }, [materias, otrosPeas]);

    // Lista única de modalidades normalizadas para filtro
    const modalidadesDisponibles = useMemo(() => {
        const unique = new Set<string>();
        materias.forEach(m => {
            const mod = formatModalidad(m.nombre_modalidad, m.id_modalidad);
            if (mod) unique.add(mod);
        });
        otrosPeas.forEach(p => {
            const mod = formatModalidad(p.modalidad);
            if (mod) unique.add(mod);
        });
        return Array.from(unique).sort();
    }, [materias, otrosPeas]);

    // Lista única y dinámica de estados presentes
        // Lista única de docentes disponibles para filtro (PEAs de otros docentes)
    const docentesDisponibles = useMemo(() => {
        const unique = new Set<string>();
        otrosPeas.forEach(p => {
            const nom = p.nombre_docente_elaborador?.trim();
            if (nom) unique.add(nom);
        });
        return Array.from(unique).sort((a, b) => a.localeCompare(b));
    }, [otrosPeas]);

    useEffect(() => {
        if (filterDocente !== 'todos' && !docentesDisponibles.includes(filterDocente)) {
            setFilterDocente('todos');
        }
    }, [docentesDisponibles, filterDocente]);

    // Lista única de semestres ordenados cronológicamente según la pestaña activa
    const semestresDisponibles = useMemo(() => {
        if (vistaActiva === 'otros_docentes') {
            return extractSemesterOptions(otrosPeas, p => ({
                raw: p.semestre_nivel ?? (p as { ciclo?: string }).ciclo
            }));
        }
        return extractSemesterOptions(materias, m => ({
            raw: m.nombre_nivel,
            idNivel: m.id_nivel
        }));
    }, [vistaActiva, materias, otrosPeas]);

    useEffect(() => {
        if (filterSemestre !== 'todos' && !semestresDisponibles.some(s => s.value === filterSemestre)) {
            setFilterSemestre('todos');
        }
    }, [semestresDisponibles, filterSemestre]);

    const estadosDisponibles = useMemo(() => {
        const baseStates = ['SinIniciar', 'EnProgreso', 'EnRevision', 'Observado', 'Aprobado', 'NoAplica'];

        const ordered = new Map<string, string>();
        baseStates.forEach(estado => {
            ordered.set(estado.toLowerCase(), estado);
        });

        materias.forEach(m => {
            const st = getPortfolioStatus(m);
            if (st && !ordered.has(st.toLowerCase())) {
                ordered.set(st.toLowerCase(), st);
            }
        });

        return Array.from(ordered.values()).map(estado => ({
            value: estado,
            label: getEstadoLabel(estado)
        }));
    }, [materias, getEstadoLabel, getPortfolioStatus]);

    // Resetear filtros si la selección previa ya no existe en el conjunto disponible
    useEffect(() => {
        if (filterCarrera !== 'todas' && !carrerasDisponibles.includes(filterCarrera)) {
            setFilterCarrera('todas');
        }
    }, [carrerasDisponibles, filterCarrera]);

    useEffect(() => {
        if (filterModalidad !== 'todas' && !modalidadesDisponibles.includes(filterModalidad)) {
            setFilterModalidad('todas');
        }
    }, [modalidadesDisponibles, filterModalidad]);

    useEffect(() => {
        if (filterEstado !== 'todos' && !estadosDisponibles.some(e => e.value.toLowerCase() === filterEstado.toLowerCase())) {
            setFilterEstado('todos');
        }
    }, [estadosDisponibles, filterEstado]);

    // Filtrado en vivo y ordenamiento invisible por más recientemente abierto (Mis Asignaturas)
    const materiasFiltradas = useMemo(() => {
        const filtradas = materias.filter(m => {
            const modNombre = formatModalidad(m.nombre_modalidad, m.id_modalidad);
            const portfolioStatus = getPortfolioStatus(m);
            const estadoLabel = getEstadoLabel(portfolioStatus);

            const semInfo = normalizeSemesterInfo(m.nombre_nivel, m.id_nivel);
            const q = search.trim().toLowerCase();

            const matchesSearch = !q ||
                m.nombre_asignatura?.toLowerCase().includes(q) ||
                m.codigo_asignatura?.toLowerCase().includes(q) ||
                m.nombre_carrera?.toLowerCase().includes(q) ||
                m.paralelo?.toLowerCase().includes(q) ||
                (m.nombre_nivel || '').toLowerCase().includes(q) ||
                semInfo.label.toLowerCase().includes(q) ||
                modNombre.toLowerCase().includes(q) ||
                estadoLabel.toLowerCase().includes(q);

            const matchesEstado =
                filterEstado === 'todos' ||
                portfolioStatus.toLowerCase() === filterEstado.toLowerCase();

            const matchesCarrera = filterCarrera === 'todas' || m.nombre_carrera === filterCarrera;

            const matchesModalidad =
                filterModalidad === 'todas' ||
                modNombre.toLowerCase() === filterModalidad.toLowerCase();

            const matchesSemestre = matchesSemesterFilter(filterSemestre, m.nombre_nivel, m.id_nivel);

            const matchesDocente =
                filterDocente === 'todos' ||
                ((m as { nombre_docente_elaborador?: string }).nombre_docente_elaborador || '').trim().toLowerCase() === filterDocente.toLowerCase();

            return matchesSearch && matchesEstado && matchesCarrera && matchesModalidad && matchesSemestre && matchesDocente;
        });

        // Algoritmo invisible: ubica de primero la materia más recientemente abierta, sea del estado que sea
        return sortSubjectsByRecentOpen(filtradas);
    }, [materias, search, filterEstado, filterCarrera, filterModalidad, filterSemestre, filterDocente, getEstadoLabel, getPortfolioStatus, recentsVersion]);

    const materiasPorSemestre = useMemo(
        () => groupItemsBySemester(materiasFiltradas, m => ({ raw: m.nombre_nivel, idNivel: m.id_nivel })),
        [materiasFiltradas]
    );

    // Filtrado en vivo y ordenamiento invisible para PEAs de otros docentes (para solicitar colaboración)
    const otrosPeasFiltrados = useMemo(() => {
        const filtrados = otrosPeas.filter(p => {
            const modNombre = formatModalidad(p.modalidad);
            const rawSemestre = p.semestre_nivel ?? (p as { ciclo?: string }).ciclo;
            const semInfo = normalizeSemesterInfo(rawSemestre);
            const q = search.trim().toLowerCase();

            const matchesSearch = !q ||
                p.nombre_asignatura?.toLowerCase().includes(q) ||
                p.codigo_asignatura?.toLowerCase().includes(q) ||
                p.nombre_carrera?.toLowerCase().includes(q) ||
                p.nombre_docente_elaborador?.toLowerCase().includes(q) ||
                (rawSemestre || '').toLowerCase().includes(q) ||
                semInfo.label.toLowerCase().includes(q) ||
                modNombre.toLowerCase().includes(q);

            const matchesCarrera = filterCarrera === 'todas' || p.nombre_carrera === filterCarrera;

            const matchesModalidad =
                filterModalidad === 'todas' ||
                modNombre.toLowerCase() === filterModalidad.toLowerCase();

            const matchesSemestre = matchesSemesterFilter(filterSemestre, rawSemestre);

            const matchesDocente =
                filterDocente === 'todos' ||
                (p.nombre_docente_elaborador || '').trim().toLowerCase() === filterDocente.toLowerCase();

            return matchesSearch && matchesCarrera && matchesModalidad && matchesSemestre && matchesDocente;
        });

        // Algoritmo Inteligente Invisible (sin botones extra):
        // 1. Recientemente abiertos por el docente (de más reciente a más antiguo)
        // 2. Colaboraciones ya aprobadas ("Colaborar / Ver PEA")
        // 3. Solicitudes de colaboración en trámite ("Solicitud Pendiente")
        // 4. Afinidad por carrera del docente (materias de la misma carrera que dicta)
        // 5. Alfabético por nombre de asignatura
        return sortOtherPeasIntelligently(
            filtrados.map(p => ({
                ...p,
                id_asignacion: p.id_asignacion ?? p.id_pea,
                uuid_pea: p.uuid,
                id_pea: p.id_pea
            })),
            carrerasPropiasDocente
        );
    }, [otrosPeas, search, filterCarrera, filterModalidad, filterSemestre, filterDocente, carrerasPropiasDocente, recentsVersion]);

    const otrosPeasPorSemestre = useMemo(
        () => groupItemsBySemester(otrosPeasFiltrados, p => ({ raw: p.semestre_nivel ?? (p as { ciclo?: string }).ciclo })),
        [otrosPeasFiltrados]
    );

    const colaboracionesActivasPeriodo = useMemo(() => {
        if (!selectedPeriodo) return colaboracionesActivas;
        const target = selectedPeriodo.trim().toUpperCase();
        return colaboracionesActivas.filter(c =>
            !c.id_periodo || c.id_periodo.trim().toUpperCase() === target
        );
    }, [colaboracionesActivas, selectedPeriodo]);

    const colaboracionesActivasFiltradas = useMemo(() => {
        const q = search.trim().toLowerCase();
        return colaboracionesActivasPeriodo.filter(c => {
            const matchesSearch = !q ||
                cleanTemplateTitle(c.template_name).toLowerCase().includes(q) ||
                (c.nombre_asignatura || '').toLowerCase().includes(q) ||
                (c.nombre_carrera || '').toLowerCase().includes(q) ||
                (c.nombre_propietario || '').toLowerCase().includes(q);
            const matchesCarrera = filterCarrera === 'todas' || c.nombre_carrera === filterCarrera;
            const matchesDocente = filterDocente === 'todos' ||
                (c.nombre_propietario || '').trim().toLowerCase() === filterDocente.toLowerCase();
            return matchesSearch && matchesCarrera && matchesDocente;
        });
    }, [colaboracionesActivasPeriodo, search, filterCarrera, filterDocente]);

    const totalColaboracionesReales = useMemo(() => {
        const otrosActivos = otrosPeas.filter(
            p => p.estado_colaboracion === 'Aprobada' || p.estado_colaboracion === 'Pendiente'
        ).length;
        return invitacionesDoc.length + colaboracionesActivasPeriodo.length + otrosActivos;
    }, [invitacionesDoc.length, colaboracionesActivasPeriodo.length, otrosPeas]);

    const mostrarDirectorio = showDirectorioOtros || Boolean(search.trim()) || filterDocente !== 'todos';

    const renderPortfolioBadge = (materia: DocenteAsignaturaDto) => {
        const estado = getPortfolioStatus(materia);
        const total = materia.documentos_requeridos ?? 0;
        const creados = materia.documentos_creados ?? 0;
        const aprobados = materia.documentos_aprobados ?? 0;
        const progressSuffix = total > 0
            ? estado === 'Aprobado'
                ? ` · ${aprobados}/${total}`
                : ` · ${creados}/${total}`
            : '';

        switch (estado) {
            case 'NoAplica':
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                        <span>Acompañamiento</span>
                    </span>
                );
            case 'SinIniciar':
            case 'NoIniciado':
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
                        <span>Sin iniciar{progressSuffix}</span>
                    </span>
                );
            case 'EnProgreso':
            case 'Borrador':
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0070f3] dark:text-blue-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0070f3]" />
                        <span>En progreso{progressSuffix}</span>
                    </span>
                );
            case 'EnRevision':
            case 'Corregido':
            case 'RevisadoCoord':
            case 'RevisadoAcad':
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0070f3] dark:text-blue-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#0070f3]" />
                        <span>{getEstadoLabel(estado)}{progressSuffix}</span>
                    </span>
                );
            case 'Observado':
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        <span>Con observaciones{progressSuffix}</span>
                    </span>
                );
            case 'Aprobado':
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>Aprobado{progressSuffix}</span>
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                        <span>{getEstadoLabel(estado)}{progressSuffix}</span>
                    </span>
                );
        }
    };

    return (
        <PageContainer>
            {/* Cabecera Principal con Selector de Período Oficial y Botón de Alternancia */}
            <PageHeader
                title="Portafolio Docente"
                description="Gestión microcurricular, expediente de asignaturas e instrumentos oficiales del período lectivo."
                className="mb-0"
            >
                <div className="flex items-center gap-3 w-full sm:w-auto">
                    <div className="w-72 sm:w-80">
                        <PeriodoSelect
                            value={selectedPeriodo}
                            onChange={handlePeriodoChange}
                            periodos={periodos}
                            placeholder="Seleccione período..."
                            disabled={loading || periodos.length === 0}
                        />
                    </div>
                </div>
            </PageHeader>

            {/* Pestañas sobre riel plano continuo */}
            <div className="border-b border-slate-200 dark:border-zinc-800">
                <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Vistas del portafolio docente">
                    <button
                        type="button"
                        onClick={() => handleTabChange('mis_asignaturas')}
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap flex items-center gap-2 ${
                            vistaActiva === 'mis_asignaturas'
                                ? 'border-[#0070f3] text-[#0070f3] dark:border-blue-400 dark:text-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <span>Mis Asignaturas</span>
                        <span className={`text-[11px] font-mono ${
                            vistaActiva === 'mis_asignaturas'
                                ? 'text-[#0070f3] dark:text-blue-400'
                                : 'text-slate-400 dark:text-zinc-500'
                        }`}>
                            {materias.length}
                        </span>
                    </button>
                    {hasGestionDocenteTemplates && (
                        <button
                            type="button"
                            onClick={() => handleTabChange('gestion_docente')}
                            className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap flex items-center gap-2 ${
                                vistaActiva === 'gestion_docente'
                                    ? 'border-[#0070f3] text-[#0070f3] dark:border-blue-400 dark:text-blue-400 font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                            }`}
                        >
                            <span>Gestión Docente</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => handleTabChange('otros_docentes')}
                        className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap flex items-center gap-2 ${
                            vistaActiva === 'otros_docentes'
                                ? 'border-[#0070f3] text-[#0070f3] dark:border-blue-400 dark:text-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <span>Colaboración Docente</span>
                        <span className={`text-[11px] font-mono ${
                            vistaActiva === 'otros_docentes'
                                ? 'text-[#0070f3] dark:text-blue-400'
                                : 'text-slate-400 dark:text-zinc-500'
                        }`}>
                            {totalColaboracionesReales}
                        </span>
                        {invitacionesDoc.length > 0 && (
                            <span
                                className="w-1.5 h-1.5 rounded-full bg-[#0070f3]"
                                title={`${invitacionesDoc.length} invitación(es) pendiente(s)`}
                            />
                        )}
                    </button>
                </nav>
            </div>

            {/* Aviso sobrio de modo solo lectura en períodos anteriores */}
            {esPeriodoHistorico && (
                <div className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-xs text-slate-600 dark:text-zinc-300 flex items-center justify-between gap-3">
                    <span>
                        Período anterior en modo <strong className="font-semibold text-slate-900 dark:text-zinc-100">solo lectura</strong>. Se muestran las asignaturas históricas o de referencia para consulta.
                    </span>
                </div>
            )}

            {/* Mensaje de Error si ocurre */}
            {error && (
                <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm flex items-center gap-3">
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {vistaActiva === 'gestion_docente' ? (
                <ScopeDocumentsPanel
                    scopeType="DOCENTE"
                    idPeriodo={selectedPeriodo}
                    title="Documentos de Gestión Docente"
                    readOnly={esPeriodoHistorico}
                />
            ) : (
            <>
            {/* Barra de Búsqueda y Filtros de Estado */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-2">
                <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                        type="text"
                        placeholder="Buscar por asignatura, código o carrera..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600"
                    />
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                    {carrerasDisponibles.length > 1 && (
                        <div className="w-48 shrink-0">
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

                    {semestresDisponibles.length > 0 && (
                        <div className="w-44 shrink-0">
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

                    {modalidadesDisponibles.length > 1 && (
                        <div className="w-44 shrink-0">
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

                    {vistaActiva === 'otros_docentes' && docentesDisponibles.length > 1 && (
                        <div className="w-56 shrink-0">
                            <GeistSelect
                                value={filterDocente}
                                onChange={val => setFilterDocente(String(val))}
                                options={[
                                    { value: 'todos', label: 'Todos los Docentes' },
                                    ...docentesDisponibles.map(d => ({ value: d, label: d }))
                                ]}
                                placeholder="Docente..."
                            />
                        </div>
                    )}

                    {vistaActiva === 'mis_asignaturas' && estadosDisponibles.length > 0 && (
                        <div className="w-44 shrink-0">
                            <GeistSelect
                                value={filterEstado}
                                onChange={val => setFilterEstado(String(val))}
                                options={[
                                    { value: 'todos', label: 'Todos los Estados' },
                                    ...estadosDisponibles
                                ]}
                                placeholder="Estado del portafolio..."
                            />
                        </div>
                    )}

                    {(search || filterCarrera !== 'todas' || filterSemestre !== 'todos' || filterModalidad !== 'todas' || filterEstado !== 'todos' || (vistaActiva === 'otros_docentes' && filterDocente !== 'todos')) && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setFilterCarrera('todas');
                                setFilterSemestre('todos');
                                setFilterModalidad('todas');
                                setFilterEstado('todos');
                                setFilterDocente('todos');
                            }}
                            className="text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors cursor-pointer shrink-0"
                            title="Restablecer filtros"
                        >
                            Limpiar
                        </button>
                    )}
                </div>
            </div>

            {/* Listado de Asignaturas / Instrumentos PEA */}
            {vistaActiva === 'mis_asignaturas' ? (
                loading ? (
                    <div className="py-20 flex flex-col items-center justify-center text-zinc-400 space-y-3">
                        <Loader2 className="w-8 h-8 animate-spin text-zinc-500" />
                        <p className="text-sm">Consultando distributivo académico y estado de PEAs...</p>
                    </div>
                ) : materiasFiltradas.length === 0 ? (
                    <SurfaceCard variant="dashed" className="py-12 px-4 text-center space-y-2">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            No se encontraron asignaturas
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                            {search || filterEstado !== 'todos' || filterCarrera !== 'todas' || filterSemestre !== 'todos' || filterModalidad !== 'todas' || filterDocente !== 'todos'
                                ? 'No hay materias que coincidan con los filtros aplicados en el período actual.'
                                : 'No existen materias asignadas para su perfil docente en este período lectivo.'}
                        </p>
                    </SurfaceCard>
                ) : (
                    <SemesterSectionList
                        groups={materiasPorSemestre}
                        renderGroupContent={(groupMaterias) => (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {groupMaterias.map((materia) => {
                                    const tienePea = Boolean(materia.id_pea && materia.id_pea > 0);
                                    const isCreating = creatingPeaId === materia.id_asignacion;
                                    const isExtra = Boolean(materia.es_extracurricular || materia.estado_pea === 'NoAplica');

                                    const handleCardClick = () => {
                                        if (isCreating) return;
                                        if (materia.id_expediente) {
                                            recordRecentSubjectOpen(materia);
                                            navigate(`/documentacion/expediente/${materia.id_expediente}`);
                                            return;
                                        }
                                        if (isExtra) {
                                            addToast(
                                                'Actividad Institucional',
                                                `"${materia.nombre_asignatura}" corresponde a carga de acompañamiento docente.`,
                                                'info'
                                            );
                                            return;
                                        }
                                        if (tienePea) {
                                            handleContinuarPea(materia);
                                        } else if (esPeriodoHistorico) {
                                            addToast(
                                                'Período histórico (solo lectura)',
                                                'No existen documentos registrados para esta asignatura en el período seleccionado.',
                                                'info'
                                            );
                                        } else {
                                            handleCrearPea(materia);
                                        }
                                    };

                                    return (
                                        <SurfaceCard
                                            key={materia.id_asignacion}
                                            interactive
                                            onClick={handleCardClick}
                                            className="group flex flex-col justify-between space-y-4 text-left"
                                        >
                                            {/* Top: Carrera y Estado */}
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium truncate">
                                                        <span className="truncate">
                                                            {materia.nombre_carrera || 'Carrera institucional'}
                                                            {materia.paralelo ? ` · Paralelo ${materia.paralelo}` : ''}
                                                        </span>
                                                    </div>
                                                    <div className="shrink-0">{renderPortfolioBadge(materia)}</div>
                                                </div>

                                                {/* Título de la Asignatura */}
                                                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-[#0070f3] dark:group-hover:text-blue-400 transition-colors leading-snug line-clamp-2">
                                                    {materia.nombre_asignatura}
                                                </h2>

                                                {/* Metadatos Curriculares */}
                                                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
                                                    {materia.codigo_asignatura && (
                                                        <>
                                                            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">{materia.codigo_asignatura}</span>
                                                            <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                        </>
                                                    )}
                                                    {materia.nombre_nivel && <span>{materia.nombre_nivel}</span>}
                                                    {materia.nombre_nivel && (
                                                        <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                    )}
                                                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                                        {formatModalidad(materia.nombre_modalidad, materia.id_modalidad)}
                                                    </span>
                                                </div>
                                                {materia.es_referencia_historica && materia.nombre_docente_titular && (
                                                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                                                        Referencia histórica · {materia.nombre_docente_titular}
                                                    </p>
                                                )}
                                            </div>

                                            {/* Barra de Acciones (solo para casos sin expediente multi-documento) */}
                                            {!materia.id_expediente && (
                                                <div className="pt-3 flex items-center justify-end border-t border-slate-100 dark:border-zinc-900">
                                                    <div className="flex items-center gap-2">
                                                        {isExtra ? (
                                                            <span className="text-xs text-zinc-400 dark:text-zinc-500">
                                                                Sin documentos requeridos
                                                            </span>
                                                        ) : tienePea ? (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleContinuarPea(materia);
                                                                }}
                                                                className="bg-[#0070f3] group-hover:bg-[#0060df] text-white shadow-xs inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                                                            >
                                                                <span>{(esPeriodoHistorico || isPeaAprobadoParaRol(materia.estado_pea, 'dosier_docente')) ? 'Ver PEA' : 'Continuar PEA'}</span>
                                                            </button>
                                                        ) : esPeriodoHistorico ? (
                                                            <span className="text-xs text-zinc-400 dark:text-zinc-500">
                                                                Sin documento
                                                            </span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleCrearPea(materia);
                                                                }}
                                                                disabled={isCreating}
                                                                className="bg-[#0070f3] group-hover:bg-[#0060df] text-white shadow-xs inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                                                            >
                                                                <span>{isCreating ? 'Inicializando...' : 'Elaborar PEA'}</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </SurfaceCard>
                                    );
                                })}
                            </div>
                        )}
                    />
                )
            ) : (
                /* Vista de Colaboración con Otros Docentes (Multi-Documento / Expediente) */
                <div className="space-y-6">
                {invitacionesDoc.length > 0 && (
                    <section aria-label="Invitaciones de colaboración recibidas" className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                Invitaciones recibidas por documento
                            </h2>
                            <span className="text-xs font-mono text-[#0070f3] dark:text-blue-400 tabular-nums">
                                {invitacionesDoc.length} pendiente{invitacionesDoc.length === 1 ? '' : 's'}
                            </span>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden">
                            {invitacionesDoc.map((inv) => {
                                const isBusy = respondingInvId === inv.id_colaborador;
                                return (
                                    <div
                                        key={inv.id_colaborador}
                                        className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                    >
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex items-center gap-2">
                                                <span className="w-2 h-2 rounded-full bg-[#0070f3] shrink-0" />
                                                <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                                                    {cleanTemplateTitle(inv.template_name)}
                                                </span>
                                            </div>
                                            <div className="text-xs text-slate-500 dark:text-zinc-400 pl-4 truncate">
                                                {[inv.nombre_asignatura, inv.nombre_carrera, inv.nombre_propietario ? `Titular: ${inv.nombre_propietario}` : null]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 pl-4 sm:pl-0">
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleResponderInvitacionDoc(inv, false)}
                                                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                                            >
                                                Rechazar
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleResponderInvitacionDoc(inv, true)}
                                                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] hover:bg-[#005bb5] text-white transition-colors cursor-pointer disabled:opacity-40"
                                            >
                                                {isBusy ? 'Procesando...' : 'Aceptar'}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {colaboracionesActivasFiltradas.length > 0 && (
                    <section aria-label="Documentos compartidos conmigo" className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                Documentos compartidos conmigo
                            </h2>
                            <span className="text-xs font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                                {colaboracionesActivasFiltradas.length} activo{colaboracionesActivasFiltradas.length === 1 ? '' : 's'}
                            </span>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden">
                            {colaboracionesActivasFiltradas.map((doc) => {
                                const stateLabel = doc.workflow_state ? getEstadoLabel(doc.workflow_state) : null;
                                const rolLabel = doc.rol_colaboracion === 'REVISOR' ? 'Revisor par' : 'Coautor';
                                return (
                                    <div
                                        key={doc.id_colaborador}
                                        className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors"
                                    >
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="flex items-center gap-2">
                                                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                                <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                                                    {cleanTemplateTitle(doc.template_name)}
                                                </span>
                                                <span className="text-[11px] text-slate-400 dark:text-zinc-500 shrink-0">
                                                    · {rolLabel}
                                                </span>
                                            </div>
                                            <div className="text-xs text-slate-500 dark:text-zinc-400 pl-4 truncate">
                                                {[
                                                    doc.nombre_asignatura,
                                                    doc.nombre_carrera,
                                                    doc.nombre_propietario ? `Titular: ${doc.nombre_propietario}` : null,
                                                    stateLabel
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 pl-4 sm:pl-0">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    navigate(
                                                        buildWorkspacePath(
                                                            doc.template_code,
                                                            doc.instance_uuid,
                                                            doc.id_expediente ? `?expediente=${doc.id_expediente}` : '',
                                                            '/documentacion/mis-proyectos?tab=otros-docentes'
                                                        )
                                                    )
                                                }
                                                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] hover:bg-[#005bb5] text-white transition-colors cursor-pointer"
                                            >
                                                Abrir documento
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {!mostrarDirectorio && invitacionesDoc.length === 0 && colaboracionesActivasFiltradas.length === 0 && (
                    <SurfaceCard variant="dashed" className="py-10 px-4 text-center space-y-3">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            No tienes documentos compartidos en este período
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                            Cuando otro docente te invite a colaborar en un documento específico desde su expediente, aparecerá aquí para que lo abras directamente.
                        </p>
                        {otrosPeas.length > 0 && (
                            <div className="pt-1">
                                <button
                                    type="button"
                                    onClick={() => setShowDirectorioOtros(true)}
                                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                >
                                    Explorar asignaturas de otros docentes ({otrosPeas.length})
                                </button>
                            </div>
                        )}
                    </SurfaceCard>
                )}

                {otrosPeas.length > 0 && (invitacionesDoc.length > 0 || colaboracionesActivasFiltradas.length > 0 || mostrarDirectorio) && (
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-zinc-800">
                        <h2 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                            Asignaturas de otros docentes
                        </h2>
                        <button
                            type="button"
                            onClick={() => setShowDirectorioOtros(prev => !prev)}
                            className="text-xs font-medium text-[#0070f3] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                            {mostrarDirectorio
                                ? 'Ocultar directorio'
                                : `Explorar asignaturas (${otrosPeas.length})`}
                        </button>
                    </div>
                )}

                {mostrarDirectorio && (loadingOtros ? (
                    <div className="py-20 flex flex-col items-center justify-center text-zinc-400 space-y-3">
                        <Loader2 className="w-8 h-8 animate-spin text-zinc-500" />
                        <p className="text-sm">Consultando instrumentos de otros docentes...</p>
                    </div>
                ) : otrosPeasFiltrados.length === 0 ? (
                    <SurfaceCard variant="dashed" className="py-12 px-4 text-center space-y-2">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            No se encontraron instrumentos de otros docentes
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                            {search || filterEstado !== 'todos' || filterCarrera !== 'todas' || filterSemestre !== 'todos' || filterModalidad !== 'todas' || filterDocente !== 'todos'
                                ? 'No hay instrumentos que coincidan con los filtros aplicados en el período actual.'
                                : 'No existen instrumentos formulados por otros docentes en este período académico.'}
                        </p>
                    </SurfaceCard>
                ) : (
                    <SemesterSectionList
                        groups={otrosPeasPorSemestre}
                        itemNoun={{ singular: 'instrumento', plural: 'instrumentos' }}
                        renderGroupContent={(groupPeas) => (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {groupPeas.map((pea) => {
                                    const isCreating = creatingPeaId === pea.id_asignacion;
                                    const isRequesting = requestingColabId === pea.id_asignacion;
                                    const tienePea = Boolean(pea.id_pea && pea.id_pea > 0 && pea.uuid);
                                    const estadoColab = pea.estado_colaboracion;
                                    const tieneAccesoColab = estadoColab === 'Aprobada';
                                    const nivelLabel = pea.semestre_nivel ?? (pea as { ciclo?: string }).ciclo;

                                    const keyIdentifier = (pea.id_pea && pea.id_pea > 0)
                                        ? `pea-${pea.id_pea}`
                                        : (pea.uuid && pea.uuid.length > 0)
                                            ? `uuid-${pea.uuid}`
                                            : (pea.id_asignacion && pea.id_asignacion > 0)
                                                ? `asig-${pea.id_asignacion}`
                                                : `asig-${pea.id_carrera}-${pea.id_asignatura}-${pea.id_docente_elaborador || 'doc'}-${pea.paralelo || 'U'}`;

                                    const handleCardClick = () => {
                                        if (tieneAccesoColab && !isCreating) {
                                            handleColaborarPea(pea);
                                        }
                                    };

                                    return (
                                        <SurfaceCard
                                            key={keyIdentifier}
                                            interactive={tieneAccesoColab}
                                            onClick={tieneAccesoColab ? handleCardClick : undefined}
                                            className="group flex flex-col justify-between space-y-4 text-left"
                                        >
                                            {/* Top: Carrera e Indicador de Colaboración */}
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium truncate">
                                                        <span className="truncate">{pea.nombre_carrera || 'Carrera Institucional'}</span>
                                                    </div>
                                                    {estadoColab === 'Aprobada' ? (
                                                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                            <span>Colaborador</span>
                                                        </div>
                                                    ) : estadoColab === 'Pendiente' ? (
                                                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                                            <span>Solicitud enviada</span>
                                                        </div>
                                                    ) : null}
                                                </div>

                                                {/* Título de la Asignatura */}
                                                <h2 className={`text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2 ${
                                                    tieneAccesoColab ? 'group-hover:text-[#0070f3] dark:group-hover:text-blue-400 transition-colors' : ''
                                                }`}>
                                                    {pea.nombre_asignatura}
                                                </h2>

                                                {/* Docente Titular y Metadatos */}
                                                <div className="space-y-1.5 pt-1">
                                                    <div className="text-xs text-zinc-600 dark:text-zinc-300 font-medium flex items-center gap-1.5 truncate">
                                                        <span className="text-zinc-400">Titular:</span>
                                                        <span className="truncate">{pea.nombre_docente_elaborador || 'Docente Asignado'}</span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                                                        {nivelLabel && <span>{nivelLabel}</span>}
                                                        {nivelLabel && (
                                                            <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                        )}
                                                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                                            {formatModalidad(pea.modalidad)}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Botón de Acción Principal - Con aislamiento de eventos */}
                                            <div className="pt-2 flex items-center justify-end border-t border-slate-100 dark:border-zinc-900">
                                                {esPeriodoHistorico ? (
                                                    (pea.id_expediente || tienePea) ? (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (pea.id_expediente) {
                                                                    navigate(`/documentacion/expediente/${pea.id_expediente}`);
                                                                } else if (pea.uuid) {
                                                                    navigate(`/documentacion/mis-proyectos/workspace/pea-oficial/${pea.uuid}?edit=pea-oficial`);
                                                                }
                                                            }}
                                                            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer"
                                                        >
                                                            <span>{pea.id_expediente ? 'Ver expediente' : 'Ver PEA'}</span>
                                                        </button>
                                                    ) : (
                                                        <span className="text-xs text-zinc-400 dark:text-zinc-500">
                                                            Solo lectura
                                                        </span>
                                                    )
                                                ) : estadoColab === 'Aprobada' ? (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleColaborarPea(pea);
                                                        }}
                                                        disabled={isCreating}
                                                        className="bg-[#0070f3] group-hover:bg-[#0060df] text-white shadow-xs inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                                                    >
                                                        <span>
                                                            {isCreating
                                                                ? 'Inicializando...'
                                                                : pea.id_expediente
                                                                    ? 'Abrir expediente'
                                                                    : tienePea
                                                                        ? (pea.estado === 'Aprobado' ? 'Ver documento' : 'Colaborar')
                                                                        : 'Iniciar y Colaborar'}
                                                        </span>
                                                    </button>
                                                ) : estadoColab === 'Pendiente' ? (
                                                    <div className="flex flex-wrap items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 px-2">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                                            <span>Solicitud pendiente</span>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setCancelarModalPea(pea);
                                                            }}
                                                            className="text-xs text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 transition-colors cursor-pointer font-medium"
                                                            title="Retirar o anular la solicitud de colaboración pendiente"
                                                        >
                                                            Cancelar solicitud
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleSolicitarColaborar(pea);
                                                        }}
                                                        disabled={isRequesting}
                                                        className="bg-[#0070f3] hover:bg-[#0060df] text-white shadow-xs inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                                                    >
                                                        <span>
                                                            {isRequesting
                                                                ? 'Enviando...'
                                                                : estadoColab === 'Rechazada'
                                                                    ? 'Volver a solicitar'
                                                                    : 'Solicitar colaboración'}
                                                        </span>
                                                    </button>
                                                )}
                                            </div>
                                        </SurfaceCard>
                                    );
                                })}
                            </div>
                        )}
                    />
                ))}
                </div>
            )}
            </>
            )}
            {/* Modal central explicativo de solicitud de colaboración */}
            <SolicitarColaboracionModal
                isOpen={colabModalPea !== null}
                onClose={() => setColabModalPea(null)}
                pea={colabModalPea}
                isRequesting={requestingColabId !== null}
                onConfirm={async (motivo) => {
                    if (!colabModalPea) return;
                    await ejecutarSolicitudColaborar(colabModalPea, motivo);
                    setColabModalPea(null);
                }}
            />

            {/* Modal central explicativo para retirar o cancelar solicitud de colaboración */}
            <CancelarColaboracionModal
                isOpen={cancelarModalPea !== null}
                onClose={() => setCancelarModalPea(null)}
                onConfirm={handleEjecutarCancelarColaboracion}
                pea={cancelarModalPea}
                isCanceling={isCanceling}
            />
        </PageContainer>
    );
};

export default MisAsignaturasPage;

