import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Loader2 } from 'lucide-react';
import {
    verificationService,
    type DocenteSearchItemDto,
    type DocenteTrazabilidadResultDto,
    type DocenteDocumentoResumenDto,
    type DocenteTimelineEventoDto,
} from '../../../services/verificationService';
import { carrerasService, type CarreraInstitucionalDto } from '../../../services/carrerasService';
import { PeriodoSelect } from '../../../components/Common/PeriodoSelect';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { usePeriodosAcademicos } from '../../../hooks/usePeriodosAcademicos';
import { useAuth } from '../../../api/AuthContext';
import { buildWorkspacePath } from '../../../core/documents/templateUrl';

interface DocenteRecorridoPanelProps {
    onVerifyCode: (code: string) => void;
}

type EstadoFiltro = 'todos' | 'borrador' | 'revision' | 'observado' | 'aprobado';
type EventoFiltro = 'todos' | 'flujo' | 'firmas';

const KNOWN_TEMPLATE_NAMES: Record<string, string> = {
    PEA_OFICIAL: 'Programa de Estudio de la Asignatura (PEA)',
    PLAN_ANALITICO: 'Plan Analítico',
    SEGUIMIENTO_TUTORIAS: 'Seguimiento de Tutorías Académicas',
    PROTOCOLO_INVESTIGACION: 'Proyecto Documental y Portafolio',
};

export const cleanDocumentTitle = (rawTitle: string, codigoPlantilla?: string): string => {
    let text = (rawTitle || '').trim();
    text = text.replace(/^[A-Z]{2,5}-\d{2,4}(?:-\d{2,4})?\s*[·\-—]\s*/i, '').trim();
    while (text.length > 0 && (' \t\r\n·-—').includes(text[text.length - 1])) {
        text = text.slice(0, -1);
    }
    text = text.trim();

    const upperKey = text.toUpperCase();
    const tplKey = (codigoPlantilla || '').trim().toUpperCase();
    const isRawTemplateCode = !text || Boolean(KNOWN_TEMPLATE_NAMES[upperKey]) || /^[A-Z0-9]+_[A-Z0-9_]+$/.test(text);
    if (isRawTemplateCode) {
        if (KNOWN_TEMPLATE_NAMES[upperKey]) {
            text = KNOWN_TEMPLATE_NAMES[upperKey];
        } else if (tplKey && KNOWN_TEMPLATE_NAMES[tplKey]) {
            text = KNOWN_TEMPLATE_NAMES[tplKey];
        } else if (text) {
            text = text
                .replace(/_/g, ' ')
                .toLowerCase()
                .replace(/^\w/, (c) => c.toUpperCase());
        } else {
            text = 'Documento institucional';
        }
    }

    text = text.replace(/^\d+\.\s*(?:Formato\s+)?/i, '').trim();
    return text || 'Documento institucional';
};

export const normalizeEstado = (estado: string): string => {
    const e = (estado || '').trim().toLowerCase();
    switch (e) {
        case 'draft':
        case 'borrador':
            return 'Borrador';
        case 'inreview':
        case 'enrevision':
        case 'en_revision':
        case 'en revisión':
            return 'En revisión';
        case 'revisadocoord':
        case 'revisado_coord':
            return 'Revisado por Coordinación';
        case 'revisadoacad':
        case 'revisado_acad':
            return 'Revisado por Coord. Académica';
        case 'observed':
        case 'observado':
            return 'Observado';
        case 'approved':
        case 'aprobado':
            return 'Aprobado';
        case 'signed':
        case 'firmado':
            return 'Firmado';
        case 'finalized':
        case 'finalizado':
            return 'Finalizado';
        case 'published':
        case 'publicado':
            return 'Publicado';
        case 'archived':
        case 'archivado':
            return 'Archivado';
        default:
            return estado?.trim() || 'Borrador';
    }
};

const matchesEstadoFiltro = (estadoLimpio: string, filtro: EstadoFiltro): boolean => {
    if (filtro === 'todos') return true;
    const e = estadoLimpio.toLowerCase();
    if (filtro === 'borrador') return e.includes('borrador');
    if (filtro === 'revision') return e.includes('revis');
    if (filtro === 'observado') return e.includes('observ');
    if (filtro === 'aprobado') return e.includes('aprobad') || e.includes('firmad') || e.includes('final') || e.includes('public');
    return true;
};

export const normalizeTimelineAction = (ev: DocenteTimelineEventoDto): string => {
    const raw = (ev.accion || '').trim();
    const match = raw.match(/cambio de estado:\s*([^\s→>-]+)\s*(?:→|->)\s*([^\s]+)/i);
    if (match) {
        const from = match[1].toLowerCase();
        const to = match[2].toLowerCase();
        if (from === 'nuevo' && (to === 'borrador' || to === 'draft')) {
            return 'Documento iniciado';
        }
        if (to === 'borrador' || to === 'draft') return 'Devuelto a borrador';
        if (to === 'enrevision' || to === 'inreview') return 'Enviado a revisión';
        if (to === 'revisadocoord') return 'Revisado por Coordinación de Carrera';
        if (to === 'revisadoacad') return 'Revisado por Coordinación Académica';
        if (to === 'observado' || to === 'observed') return 'Devuelto con observaciones';
        if (to === 'aprobado' || to === 'approved') return 'Documento aprobado';
        if (to === 'firmado' || to === 'signed') return 'Documento firmado';
        return `Actualizado a ${normalizeEstado(to)}`;
    }
    return raw || 'Actualización registrada';
};

const normalizeTimelineActor = (actor?: string): string => {
    const a = (actor || '').trim();
    if (!a) return '';
    if (a.toLowerCase() === 'sistema dosier' || a.toLowerCase() === 'sistema') return '';
    return a;
};

const normalizeTimelineDetail = (detalle?: string): string => {
    const d = (detalle || '').trim();
    if (!d) return '';
    if (
        d.toLowerCase().includes('asignación de sigafi') ||
        d.toLowerCase().includes('creación inicial del pea') ||
        /^código\s+/i.test(d)
    ) {
        return '';
    }
    return d;
};

const getStatusDotClass = (estado: string): string => {
    const e = (estado || '').toLowerCase();
    if (e.includes('aprobad') || e.includes('signed') || e.includes('firmad') || e.includes('valid') || e.includes('final') || e.includes('public')) {
        return 'bg-emerald-500';
    }
    if (e.includes('observ') || e.includes('revoc') || e.includes('rechaz')) {
        return 'bg-amber-500';
    }
    if (e.includes('revis') || e.includes('pend')) {
        return 'bg-[#0070f3]';
    }
    return 'bg-slate-400 dark:bg-zinc-500';
};

const formatDateShort = (iso?: string): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatTimeShort = (iso?: string): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
};

const ESTADO_OPTIONS: Array<{ id: EstadoFiltro; label: string }> = [
    { id: 'todos', label: 'Todos' },
    { id: 'borrador', label: 'Borrador' },
    { id: 'revision', label: 'En revisión' },
    { id: 'observado', label: 'Observado' },
    { id: 'aprobado', label: 'Aprobados' },
];

const EVENTO_OPTIONS: Array<{ id: EventoFiltro; label: string }> = [
    { id: 'todos', label: 'Todo' },
    { id: 'flujo', label: 'Flujo documental' },
    { id: 'firmas', label: 'Firmas' },
];

export const DocenteRecorridoPanel: React.FC<DocenteRecorridoPanelProps> = ({ onVerifyCode }) => {
    const navigate = useNavigate();
    const { user, activeRole, isAdmin, isCoordCarrera, isCoordAcad, isVicerrector } = useAuth();

    const isGlobalScope = isAdmin || isCoordAcad || isVicerrector ||
        ['dosier_admin', 'dosier_coord_acad', 'dosier_vicerrector'].includes(activeRole);
    const isSupervisor = isGlobalScope || isCoordCarrera || activeRole === 'dosier_coord_carrera';
    const isDocenteOnly = !isSupervisor;

    const myIdentityId = user?.id_sigafi || user?.idSigafi || user?.id_referencia ||
        (user?.id_usuario ? `USR-${user.id_usuario}` : '');

    const { periodos, periodoActivo } = usePeriodosAcademicos();
    const [carreras, setCarreras] = useState<CarreraInstitucionalDto[]>([]);
    const [query, setQuery] = useState('');
    const [periodoFiltro, setPeriodoFiltro] = useState<string>('');
    const [carreraFiltro, setCarreraFiltro] = useState<string>('');

    const [docentes, setDocentes] = useState<DocenteSearchItemDto[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);

    const [selectedDocenteId, setSelectedDocenteId] = useState<string | null>(
        isDocenteOnly && myIdentityId ? myIdentityId : null
    );
    const [recorridoData, setRecorridoData] = useState<DocenteTrazabilidadResultDto | null>(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [detailError, setDetailError] = useState<string | null>(null);

    const [detailTab, setDetailTab] = useState<'documentos' | 'recorrido'>('documentos');
    const [docSearch, setDocSearch] = useState('');
    const [estadoFiltro, setEstadoFiltro] = useState<EstadoFiltro>('todos');
    const [eventoFiltro, setEventoFiltro] = useState<EventoFiltro>('todos');

    useEffect(() => {
        if (periodoActivo?.id_periodo) {
            setPeriodoFiltro(prev => prev || periodoActivo.id_periodo);
        }
    }, [periodoActivo]);

    useEffect(() => {
        if (!isGlobalScope) return;
        let cancelled = false;
        carrerasService.getCarrerasInstitucionales()
            .then(list => {
                if (!cancelled) setCarreras(list);
            })
            .catch(() => {
                if (!cancelled) setCarreras([]);
            });
        return () => { cancelled = true; };
    }, [isGlobalScope]);

    const fetchDocentes = useCallback(async (qText: string, per: string, carId: string) => {
        if (isDocenteOnly) return;
        setSearching(true);
        setSearchError(null);
        try {
            const parsedCarrera = carId ? Number(carId) : undefined;
            const list = await verificationService.buscarDocentes({
                q: qText.trim() || undefined,
                idPeriodo: per || undefined,
                idCarrera: parsedCarrera && !Number.isNaN(parsedCarrera) ? parsedCarrera : undefined,
            });
            setDocentes(Array.isArray(list) ? list : []);
        } catch (err: any) {
            setSearchError(err?.response?.data?.error || 'No se pudo consultar la lista de personas.');
            setDocentes([]);
        } finally {
            setSearching(false);
        }
    }, [isDocenteOnly]);

    useEffect(() => {
        if (isDocenteOnly) return;
        const timer = setTimeout(() => {
            fetchDocentes(query, periodoFiltro, carreraFiltro);
        }, 280);
        return () => clearTimeout(timer);
    }, [query, periodoFiltro, carreraFiltro, isDocenteOnly, fetchDocentes]);

    useEffect(() => {
        if (!isDocenteOnly && docentes.length > 0) {
            const existsInList = docentes.some(d => d.id_profesor === selectedDocenteId);
            if (!selectedDocenteId || !existsInList) {
                setSelectedDocenteId(docentes[0].id_profesor);
            }
        }
    }, [isDocenteOnly, selectedDocenteId, docentes]);

    const loadDocenteDetail = useCallback(async (idProfesor: string, per: string) => {
        if (!idProfesor) return;
        setLoadingDetail(true);
        setDetailError(null);
        try {
            const data = await verificationService.obtenerRecorridoDocente(idProfesor, per || undefined);
            setRecorridoData(data);
        } catch (err: any) {
            setDetailError(
                err?.response?.status === 403
                    ? 'No tiene permisos para consultar el expediente de esta persona.'
                    : (err?.response?.data?.error || 'No se pudo cargar el historial documental.')
            );
            setRecorridoData(null);
        } finally {
            setLoadingDetail(false);
        }
    }, []);

    useEffect(() => {
        if (selectedDocenteId) {
            loadDocenteDetail(selectedDocenteId, periodoFiltro);
        }
    }, [selectedDocenteId, periodoFiltro, loadDocenteDetail]);

    const handleOpenMonitoring = (uuid: string) => {
        const prefix = isSupervisor ? '/documentacion' : '/documentacion/mis-proyectos';
        navigate(`${prefix}/monitoreo/${uuid}`);
    };

    const handleOpenInstance = (doc: DocenteDocumentoResumenDto) => {
        const prefix = isSupervisor ? '/documentacion' : '/documentacion/mis-proyectos';
        const targetUuid = doc.entity_uuid || doc.documento_uuid;
        navigate(buildWorkspacePath(doc.codigo_plantilla || 'PEA_OFICIAL', targetUuid, '', prefix));
    };

    const periodoLabelById = useMemo(() => {
        const map = new Map<string, string>();
        for (const p of periodos) {
            if (p.id_periodo) {
                map.set(p.id_periodo, p.nombre || p.id_periodo);
            }
        }
        return map;
    }, [periodos]);

    const carreraOptions = useMemo(() => [
        { value: '', label: 'Todas las carreras' },
        ...carreras.map(c => ({ value: String(c.id_carrera), label: c.nombre })),
    ], [carreras]);

    const documentosLimpios = useMemo(() => {
        if (!recorridoData?.documentos) return [];
        const seen = new Set<string>();
        const result: Array<DocenteDocumentoResumenDto & { tituloLimpio: string; estadoLimpio: string; tipoEtiqueta: string }> = [];

        for (const doc of recorridoData.documentos) {
            const tituloLimpio = cleanDocumentTitle(doc.titulo, doc.codigo_plantilla);
            const estadoLimpio = normalizeEstado(doc.estado);
            const tipoEtiqueta = doc.tipo_origen === 'PEA' ? 'Programa de Estudio (PEA)' : 'Documento institucional';
            const tieneFirmas = (doc.firmas?.length || 0) > 0;

            if (!tieneFirmas && estadoLimpio === 'Borrador') {
                const dedupeKey = `${doc.tipo_origen}|${tituloLimpio.toLowerCase()}|${(doc.asignatura || '').toLowerCase()}|${(doc.carrera || '').toLowerCase()}|${doc.periodo || ''}`;
                if (seen.has(dedupeKey)) continue;
                seen.add(dedupeKey);
            }

            result.push({
                ...doc,
                tituloLimpio,
                estadoLimpio,
                tipoEtiqueta,
            });
        }
        return result;
    }, [recorridoData]);

    const documentosFiltrados = useMemo(() => {
        const q = docSearch.trim().toLowerCase();
        return documentosLimpios.filter(doc => {
            if (!matchesEstadoFiltro(doc.estadoLimpio, estadoFiltro)) return false;
            if (!q) return true;
            return (
                doc.tituloLimpio.toLowerCase().includes(q) ||
                (doc.asignatura || '').toLowerCase().includes(q) ||
                (doc.carrera || '').toLowerCase().includes(q) ||
                doc.estadoLimpio.toLowerCase().includes(q)
            );
        });
    }, [documentosLimpios, docSearch, estadoFiltro]);

    const resumenMetricas = useMemo(() => {
        const total = documentosLimpios.length;
        const enRevision = documentosLimpios.filter(d => matchesEstadoFiltro(d.estadoLimpio, 'revision')).length;
        const aprobados = documentosLimpios.filter(d => matchesEstadoFiltro(d.estadoLimpio, 'aprobado')).length;
        const firmasEnDocs = documentosLimpios.reduce(
            (acc, d) => acc + (d.firmas?.filter(f => (f.es_valida ?? f.esValida ?? true)).length || 0),
            0
        );
        const firmas = Math.max(firmasEnDocs, recorridoData?.docente?.total_firmas ?? 0);
        return { total, enRevision, aprobados, firmas };
    }, [documentosLimpios, recorridoData]);

    const eventosLimpios = useMemo(() => {
        if (!recorridoData?.recorrido) return [];
        const seen = new Set<string>();
        const result: Array<DocenteTimelineEventoDto & { tituloLimpio: string; accionLimpia: string; actorLimpio: string; detalleLimpio: string }> = [];

        for (const ev of recorridoData.recorrido) {
            if (ev.tipo === 'AUDITORIA_DOC') continue;

            const tituloLimpio = cleanDocumentTitle(ev.documento_titulo);
            const accionLimpia = normalizeTimelineAction(ev);
            const actorLimpio = normalizeTimelineActor(ev.actor);
            const detalleLimpio = normalizeTimelineDetail(ev.detalle);
            const minuteStamp = `${formatDateShort(ev.fecha)} ${formatTimeShort(ev.fecha)}`;

            const dedupeKey = `${tituloLimpio.toLowerCase()}|${accionLimpia.toLowerCase()}|${actorLimpio.toLowerCase()}|${minuteStamp}`;
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);

            result.push({
                ...ev,
                tituloLimpio,
                accionLimpia,
                actorLimpio,
                detalleLimpio,
            });
        }
        return result;
    }, [recorridoData]);

    const eventosFiltrados = useMemo(() => {
        if (eventoFiltro === 'todos') return eventosLimpios;
        if (eventoFiltro === 'firmas') return eventosLimpios.filter(ev => ev.tipo === 'FIRMA');
        return eventosLimpios.filter(ev => ev.tipo !== 'FIRMA');
    }, [eventosLimpios, eventoFiltro]);

    const renderDetailCard = () => {
        if (loadingDetail) {
            return (
                <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-10 flex items-center justify-center gap-3">
                    <Loader2 size={18} className="animate-spin text-[#0070f3]" />
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                        Cargando historial documental...
                    </span>
                </div>
            );
        }

        if (detailError) {
            return (
                <div className="bg-white dark:bg-zinc-950 border border-red-200 dark:border-red-900/50 rounded-xl p-6 text-xs text-red-600 dark:text-red-400">
                    {detailError}
                </div>
            );
        }

        if (!recorridoData) {
            return (
                <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-10 text-center">
                    <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        Seleccione una persona
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                        Elija una persona de la lista izquierda para consultar sus documentos, firmas y recorrido cronológico.
                    </p>
                </div>
            );
        }

        const headerMeta = [
            recorridoData.docente.rol_principal,
            ...(recorridoData.docente.carreras || []),
        ].filter(Boolean);

        return (
            <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                {/* Cabecera del expediente */}
                <div className="px-6 py-5 border-b border-slate-200 dark:border-zinc-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-white">
                                {recorridoData.docente.nombre_completo}
                            </h3>
                            {headerMeta.length > 0 && (
                                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                    {headerMeta.join(' · ')}
                                </p>
                            )}
                        </div>
                        {isDocenteOnly && (
                            <div className="w-full sm:w-64 shrink-0">
                                <PeriodoSelect
                                    value={periodoFiltro}
                                    onChange={setPeriodoFiltro}
                                    periodos={periodos}
                                    includeAllOption
                                    allOptionLabel="Todos los períodos"
                                    placeholder="Todos los períodos"
                                />
                            </div>
                        )}
                    </div>

                    {/* Resumen técnico clave-valor sobrio */}
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-zinc-800">
                        <div>
                            <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Documentos
                            </dt>
                            <dd className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 tabular-nums">
                                {resumenMetricas.total}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                En revisión
                            </dt>
                            <dd className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 tabular-nums">
                                {resumenMetricas.enRevision}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Aprobados
                            </dt>
                            <dd className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 tabular-nums">
                                {resumenMetricas.aprobados}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Firmas válidas
                            </dt>
                            <dd className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 tabular-nums">
                                {resumenMetricas.firmas}
                            </dd>
                        </div>
                    </dl>
                </div>

                {/* Riel plano de subpestañas */}
                <div className="px-6 border-b border-slate-200 dark:border-zinc-800">
                    <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar">
                        <button
                            type="button"
                            onClick={() => setDetailTab('documentos')}
                            className={`py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                                detailTab === 'documentos'
                                    ? 'border-[#0070f3] dark:border-blue-400 text-[#0070f3] dark:text-blue-400'
                                    : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                            }`}
                        >
                            Documentos ({documentosLimpios.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDetailTab('recorrido')}
                            className={`py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                                detailTab === 'recorrido'
                                    ? 'border-[#0070f3] dark:border-blue-400 text-[#0070f3] dark:text-blue-400'
                                    : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                            }`}
                        >
                            Recorrido cronológico ({eventosLimpios.length})
                        </button>
                    </nav>
                </div>

                {/* Contenido de subpestaña */}
                <div className="p-6">
                    {detailTab === 'documentos' && (
                        <>
                            {documentosLimpios.length > 0 && (
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100 dark:border-zinc-800">
                                    <div className="flex flex-wrap items-center gap-4">
                                        {ESTADO_OPTIONS.map(opt => {
                                            const active = estadoFiltro === opt.id;
                                            return (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    onClick={() => setEstadoFiltro(opt.id)}
                                                    className={`text-xs transition-colors ${
                                                        active
                                                            ? 'font-semibold text-[#0070f3] dark:text-blue-400'
                                                            : 'font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                                                    }`}
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="relative w-full md:w-60">
                                        <Search
                                            size={13}
                                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500 pointer-events-none"
                                        />
                                        <input
                                            type="text"
                                            value={docSearch}
                                            onChange={(e) => setDocSearch(e.target.value)}
                                            placeholder="Filtrar documento..."
                                            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0070f3]"
                                        />
                                    </div>
                                </div>
                            )}

                            {documentosFiltrados.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
                                    {documentosLimpios.length === 0
                                        ? 'No se registran documentos para el período seleccionado.'
                                        : 'Ningún documento coincide con el filtro aplicado.'}
                                </p>
                            ) : (
                                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                                    {documentosFiltrados.map((doc) => {
                                        const periodoLegible = !periodoFiltro && doc.periodo
                                            ? (periodoLabelById.get(doc.periodo) || '')
                                            : '';
                                        const asignaturaContexto = doc.tipo_origen !== 'PEA' &&
                                            doc.asignatura &&
                                            !doc.tituloLimpio.toLowerCase().includes(doc.asignatura.toLowerCase())
                                            ? doc.asignatura
                                            : '';
                                        const metaParts = [
                                            doc.tipoEtiqueta,
                                            asignaturaContexto,
                                            doc.carrera,
                                            periodoLegible,
                                        ].filter(Boolean);
                                        const updatedStr = formatDateShort(doc.fecha_actualizacion);

                                        return (
                                            <div key={`${doc.tipo_origen}-${doc.documento_uuid}`} className="py-4 first:pt-0 last:pb-0">
                                                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                                    <div>
                                                        <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                                                            {doc.tituloLimpio}
                                                        </h4>
                                                        <div className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                                            {metaParts.join(' · ')}
                                                            {updatedStr ? ` · Actualizado ${updatedStr}` : ''}
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-col md:items-end gap-1.5 shrink-0">
                                                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200">
                                                            <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotClass(doc.estadoLimpio)}`} />
                                                            {doc.estadoLimpio}
                                                        </div>
                                                        {doc.tipo_origen === 'PEA' ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenMonitoring(doc.documento_uuid)}
                                                                className="text-xs font-semibold text-[#0070f3] dark:text-blue-400 hover:underline"
                                                            >
                                                                Ver seguimiento
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenInstance(doc)}
                                                                className="text-xs font-semibold text-[#0070f3] dark:text-blue-400 hover:underline"
                                                            >
                                                                Abrir documento
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {doc.firmas && doc.firmas.length > 0 && (
                                                    <div className="mt-3 pl-4 border-l border-slate-200 dark:border-zinc-800 space-y-1.5">
                                                        {doc.firmas.map((f, idx) => {
                                                            const fCode = f.firma_code || f.firmaCode || '';
                                                            const fNom = f.firmante_nombre || f.firmanteNombre || '';
                                                            const fRol = f.firmante_rol || f.firmanteRol || '';
                                                            const fFecha = f.fecha_firma || f.fechaFirma;
                                                            const fVal = f.es_valida !== undefined ? f.es_valida : (f.esValida ?? true);
                                                            return (
                                                                <div key={fCode || idx} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                                    <span className="text-slate-600 dark:text-zinc-300">
                                                                        {idx + 1}. {fNom}{fRol ? ` · ${fRol}` : ''}
                                                                    </span>
                                                                    <div className="flex items-center gap-3 text-slate-500 dark:text-zinc-400">
                                                                        <span className="inline-flex items-center gap-1.5">
                                                                            <span className={`w-1.5 h-1.5 rounded-full ${fVal ? 'bg-emerald-500' : 'bg-red-500'}`} />
                                                                            {fVal ? 'Firma válida' : 'Revocada'}
                                                                        </span>
                                                                        {fFecha && <span className="tabular-nums">{formatDateShort(fFecha)}</span>}
                                                                        {fCode && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => onVerifyCode(fCode)}
                                                                                className="font-medium text-[#0070f3] dark:text-blue-400 hover:underline"
                                                                            >
                                                                                Verificar firma
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}

                    {detailTab === 'recorrido' && (
                        <>
                            {eventosLimpios.length > 0 && (
                                <div className="flex flex-wrap items-center gap-4 pb-4 mb-4 border-b border-slate-100 dark:border-zinc-800">
                                    {EVENTO_OPTIONS.map(opt => {
                                        const active = eventoFiltro === opt.id;
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setEventoFiltro(opt.id)}
                                                className={`text-xs transition-colors ${
                                                    active
                                                        ? 'font-semibold text-[#0070f3] dark:text-blue-400'
                                                        : 'font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {eventosFiltrados.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
                                    No existen eventos registrados para el filtro seleccionado.
                                </p>
                            ) : (
                                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                                    {eventosFiltrados.map((ev, idx) => (
                                        <div key={`${ev.documento_uuid}-${ev.fecha}-${idx}`} className="py-3.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start justify-between gap-2">
                                            <div>
                                                <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                                                    {ev.tituloLimpio}
                                                </div>
                                                <div className="text-xs text-slate-600 dark:text-zinc-300 mt-0.5">
                                                    {ev.accionLimpia}
                                                    {ev.actorLimpio ? ` · ${ev.actorLimpio}` : ''}
                                                </div>
                                                {ev.detalleLimpio && (
                                                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                                                        {ev.detalleLimpio}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="flex flex-col md:items-end gap-1 shrink-0 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                                                <span>
                                                    {formatDateShort(ev.fecha)} · {formatTimeShort(ev.fecha)}
                                                </span>
                                                {ev.firma_code && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onVerifyCode(ev.firma_code!)}
                                                        className="font-medium text-[#0070f3] dark:text-blue-400 hover:underline"
                                                    >
                                                        Verificar firma
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        );
    };

    if (isDocenteOnly) {
        return <div className="w-full">{renderDetailCard()}</div>;
    }

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Columna izquierda: Buscador y lista de personas (supervisores) */}
            <div className="lg:col-span-5 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-5 md:p-6">
                <div className="space-y-3">
                    <div className="relative">
                        <Search
                            size={14}
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500 pointer-events-none"
                        />
                        <input
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar persona por nombre o correo..."
                            className="w-full pl-9 pr-4 py-2.5 text-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0070f3]"
                        />
                    </div>

                    <div className="space-y-2.5">
                        <PeriodoSelect
                            value={periodoFiltro}
                            onChange={setPeriodoFiltro}
                            periodos={periodos}
                            includeAllOption
                            allOptionLabel="Todos los períodos"
                            placeholder="Todos los períodos"
                        />
                        {isGlobalScope && carreras.length > 0 && (
                            <GeistSelect
                                value={carreraFiltro}
                                onChange={setCarreraFiltro}
                                options={carreraOptions}
                                placeholder="Todas las carreras"
                            />
                        )}
                    </div>
                </div>

                <div className="mt-4 border-t border-slate-100 dark:border-zinc-800 pt-3">
                    {searching ? (
                        <div className="flex items-center gap-2 py-6 text-xs text-slate-500 dark:text-zinc-400">
                            <Loader2 size={14} className="animate-spin text-[#0070f3]" />
                            Buscando personas...
                        </div>
                    ) : searchError ? (
                        <p className="text-xs text-red-600 dark:text-red-400 py-2">{searchError}</p>
                    ) : docentes.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
                            No se encontraron personas con los criterios ingresados.
                        </p>
                    ) : (
                        <div className="divide-y divide-slate-100 dark:divide-zinc-800 max-h-[520px] overflow-y-auto pr-1">
                            {docentes.map((doc) => {
                                const isSelected = selectedDocenteId === doc.id_profesor;
                                const subParts = [
                                    doc.rol_principal && doc.rol_principal !== 'Docente' ? doc.rol_principal : '',
                                    doc.carreras && doc.carreras.length > 0
                                        ? `${doc.carreras.slice(0, 2).join(', ')}${doc.carreras.length > 2 ? ` (+${doc.carreras.length - 2})` : ''}`
                                        : (doc.rol_principal === 'Docente' ? 'Docente' : ''),
                                ].filter(Boolean);

                                const countParts = [
                                    `${doc.total_documentos} docs`,
                                    (doc.total_firmas ?? 0) > 0 ? `${doc.total_firmas} firmas` : '',
                                ].filter(Boolean);

                                return (
                                    <button
                                        key={doc.id_profesor}
                                        type="button"
                                        onClick={() => setSelectedDocenteId(doc.id_profesor)}
                                        className={`w-full text-left py-3 px-3 flex flex-col gap-1 transition-colors rounded-lg ${
                                            isSelected
                                                ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                                : 'hover:bg-slate-50 dark:hover:bg-zinc-900'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                                                {doc.nombre_completo}
                                            </span>
                                            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 shrink-0 tabular-nums">
                                                {countParts.join(' · ')}
                                            </span>
                                        </div>
                                        {subParts.length > 0 && (
                                            <div className="text-xs text-slate-500 dark:text-zinc-400">
                                                {subParts.join(' · ')}
                                            </div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* Columna derecha: Detalle de la persona seleccionada */}
            <div className="lg:col-span-7">
                {renderDetailCard()}
            </div>
        </div>
    );
};
