import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Loader2 } from 'lucide-react';
import {
    verificationService,
    type DocenteSearchItemDto,
    type DocenteTrazabilidadResultDto,
} from '../../../services/verificationService';
import { docenteAsignaturasService } from '../../../services/docenteAsignaturasService';
import { useAuth } from '../../../api/AuthContext';

interface DocenteRecorridoPanelProps {
    onVerifyCode: (code: string) => void;
}

const getStatusDotClass = (estado: string): string => {
    const e = (estado || '').toLowerCase();
    if (e.includes('aprobad') || e.includes('signed') || e.includes('valid') || e.includes('final')) {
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

export const DocenteRecorridoPanel: React.FC<DocenteRecorridoPanelProps> = ({ onVerifyCode }) => {
    const navigate = useNavigate();
    const { user, activeRole, isAdmin, isCoordCarrera, isCoordAcad, isVicerrector } = useAuth();

    const isSupervisor = isAdmin || isCoordCarrera || isCoordAcad || isVicerrector ||
        ['dosier_admin', 'dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector'].includes(activeRole);
    const isDocenteOnly = !isSupervisor;

    const myIdSigafi = user?.id_sigafi || user?.idSigafi || user?.id_referencia || '';

    const [query, setQuery] = useState('');
    const [periodoFiltro, setPeriodoFiltro] = useState<string>('');
    const [periodos, setPeriodos] = useState<Array<{ id_periodo?: string; nombre?: string; activo?: boolean }>>([]);

    const [docentes, setDocentes] = useState<DocenteSearchItemDto[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);

    const [selectedDocenteId, setSelectedDocenteId] = useState<string | null>(
        isDocenteOnly && myIdSigafi ? myIdSigafi : null
    );
    const [recorridoData, setRecorridoData] = useState<DocenteTrazabilidadResultDto | null>(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [detailError, setDetailError] = useState<string | null>(null);

    const [detailTab, setDetailTab] = useState<'documentos' | 'recorrido'>('documentos');

    useEffect(() => {
        let mounted = true;
        docenteAsignaturasService.getPeriodosAcademicos()
            .then((list: any[]) => {
                if (!mounted || !Array.isArray(list)) return;
                setPeriodos(list);
                const activo = list.find((p: any) => p.activo === true || p.activo === 1);
                const idActivo = activo?.id_periodo ?? activo?.idPeriodo;
                if (idActivo) {
                    setPeriodoFiltro((prev) => prev || idActivo);
                }
            })
            .catch(() => {
                // Silencioso si no hay períodos disponibles
            });
        return () => { mounted = false; };
    }, []);

    const fetchDocentes = useCallback(async (qText: string, per: string) => {
        if (isDocenteOnly) return;
        setSearching(true);
        setSearchError(null);
        try {
            const list = await verificationService.buscarDocentes({
                q: qText.trim() || undefined,
                idPeriodo: per || undefined,
            });
            setDocentes(Array.isArray(list) ? list : []);
        } catch (err: any) {
            setSearchError(err?.response?.data?.error || 'No se pudo consultar la lista de docentes.');
            setDocentes([]);
        } finally {
            setSearching(false);
        }
    }, [isDocenteOnly]);

    useEffect(() => {
        if (isDocenteOnly) return;
        const timer = setTimeout(() => {
            fetchDocentes(query, periodoFiltro);
        }, 280);
        return () => clearTimeout(timer);
    }, [query, periodoFiltro, isDocenteOnly, fetchDocentes]);

    useEffect(() => {
        if (!isDocenteOnly && !selectedDocenteId && docentes.length > 0) {
            setSelectedDocenteId(docentes[0].id_profesor);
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
                    ? 'No tiene permisos para consultar el expediente de este docente.'
                    : (err?.response?.data?.error || 'No se pudo cargar el recorrido del docente.')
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

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Columna izquierda: Buscador y lista de docentes (o ficha del docente logueado) */}
            <div className="lg:col-span-5 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-5 md:p-6">
                <div className="space-y-3">
                    {!isDocenteOnly ? (
                        <div className="relative">
                            <Search
                                size={14}
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500 pointer-events-none"
                            />
                            <input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Buscar docente por nombre, cédula o correo..."
                                className="w-full pl-9 pr-4 py-2.5 text-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0070f3]"
                            />
                        </div>
                    ) : (
                        <div>
                            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Expediente Personal
                            </p>
                            <h2 className="text-base font-semibold text-slate-900 dark:text-white mt-1">
                                {user?.nombre_completo || 'Docente'}
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                Historial de asignaturas, documentos y firmas
                            </p>
                        </div>
                    )}

                    <div>
                        <select
                            value={periodoFiltro}
                            onChange={(e) => setPeriodoFiltro(e.target.value)}
                            aria-label="Filtrar por período académico"
                            className="w-full px-3 py-2 text-xs font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0070f3]"
                        >
                            <option value="">Todos los períodos</option>
                            {periodos.map((p: any) => {
                                const idP = p.id_periodo ?? p.idPeriodo ?? '';
                                const nomP = p.nombre ?? p.periodo ?? idP;
                                if (!idP) return null;
                                return (
                                    <option key={idP} value={idP}>
                                        {nomP}
                                    </option>
                                );
                            })}
                        </select>
                    </div>
                </div>

                {/* Lista de resultados de docentes (solo para roles con alcance > 1) */}
                {!isDocenteOnly && (
                    <div className="mt-4 border-t border-slate-100 dark:border-zinc-800 pt-3">
                        {searching ? (
                            <div className="flex items-center gap-2 py-6 text-xs text-slate-500 dark:text-zinc-400">
                                <Loader2 size={14} className="animate-spin text-[#0070f3]" />
                                Buscando docentes según su alcance...
                            </div>
                        ) : searchError ? (
                            <p className="text-xs text-red-600 dark:text-red-400 py-2">{searchError}</p>
                        ) : docentes.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
                                No se encontraron docentes con los criterios ingresados dentro de su alcance.
                            </p>
                        ) : (
                            <div className="divide-y divide-slate-100 dark:divide-zinc-800 max-h-[520px] overflow-y-auto pr-1">
                                {docentes.map((doc) => {
                                    const isSelected = selectedDocenteId === doc.id_profesor;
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
                                                    {doc.total_documentos} docs
                                                </span>
                                            </div>
                                            <div className="text-xs text-slate-500 dark:text-zinc-400">
                                                {doc.id_profesor}
                                                {doc.carreras && doc.carreras.length > 0
                                                    ? ` · ${doc.carreras.slice(0, 2).join(', ')}${doc.carreras.length > 2 ? ` (+${doc.carreras.length - 2})` : ''}`
                                                    : ''}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Columna derecha: Detalle del docente seleccionado (documentos, recorrido, asignaturas) */}
            <div className="lg:col-span-7">
            {loadingDetail && (
                <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-10 flex items-center justify-center gap-3">
                    <Loader2 size={18} className="animate-spin text-[#0070f3]" />
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                        Cargando documentos y recorrido del docente...
                    </span>
                </div>
            )}

            {detailError && !loadingDetail && (
                <div className="bg-white dark:bg-zinc-950 border border-red-200 dark:border-red-900/50 rounded-xl p-6 text-xs text-red-600 dark:text-red-400">
                    {detailError}
                </div>
            )}

            {!recorridoData && !loadingDetail && !detailError && (
                <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-10 text-center">
                    <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        Seleccione un docente
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                        Elija un profesor de la lista izquierda para consultar sus documentos, firmas y recorrido cronológico.
                    </p>
                </div>
            )}

            {recorridoData && !loadingDetail && (
                <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                    {/* Cabecera limpia del docente: solo nombre y carrera */}
                    <div className="px-6 py-5 border-b border-slate-200 dark:border-zinc-800">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                            {recorridoData.docente.nombre_completo}
                        </h3>
                        {recorridoData.docente.carreras && recorridoData.docente.carreras.length > 0 && (
                            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                {recorridoData.docente.carreras.join(' · ')}
                            </p>
                        )}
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
                                Documentos ({recorridoData.documentos.length})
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
                                Recorrido cronológico ({recorridoData.recorrido.filter((ev) => ev.tipo !== 'AUDITORIA_DOC').length})
                            </button>
                        </nav>
                    </div>

                    {/* Contenido de subpestaña */}
                    <div className="p-6">
                        {detailTab === 'documentos' && (
                            recorridoData.documentos.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
                                    Este docente no registra documentos emitidos o en elaboración para el filtro seleccionado.
                                </p>
                            ) : (
                                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                                    {recorridoData.documentos.map((doc) => {
                                        const verifyCode = doc.traceability_code ||
                                            doc.firmas?.[doc.firmas.length - 1]?.firma_code ||
                                            doc.firmas?.[doc.firmas.length - 1]?.firmaCode;
                                        return (
                                            <div key={`${doc.tipo_origen}-${doc.documento_uuid}`} className="py-4 first:pt-0 last:pb-0">
                                                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                                    <div>
                                                        <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                                                            {doc.titulo}
                                                        </h4>
                                                        {(doc.carrera || doc.periodo) && (
                                                            <div className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                                                {[doc.carrera, doc.periodo].filter(Boolean).join(' · ')}
                                                            </div>
                                                        )}
                                                        {(!doc.firmas || doc.firmas.length === 0) && verifyCode && (
                                                            <div className="text-xs font-mono text-slate-500 dark:text-zinc-400 mt-1">
                                                                {verifyCode}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-col md:items-end gap-1.5 shrink-0">
                                                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200">
                                                            <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotClass(doc.estado)}`} />
                                                            {doc.estado}
                                                        </div>
                                                        {doc.tipo_origen === 'PEA' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenMonitoring(doc.documento_uuid)}
                                                                className="text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white"
                                                            >
                                                                Ver monitoreo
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
                                                                        {idx + 1}. {fNom} · {fRol}
                                                                    </span>
                                                                    <div className="flex items-center gap-3 text-slate-500 dark:text-zinc-400">
                                                                        <span className="inline-flex items-center gap-1.5">
                                                                            <span className={`w-1.5 h-1.5 rounded-full ${fVal ? 'bg-emerald-500' : 'bg-red-500'}`} />
                                                                            {fVal ? 'Válida' : 'Revocada'}
                                                                        </span>
                                                                        {fFecha && <span>{new Date(fFecha).toLocaleDateString()}</span>}
                                                                        {fCode && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => onVerifyCode(fCode)}
                                                                                className="font-mono text-[#0070f3] dark:text-blue-400 hover:underline"
                                                                            >
                                                                                {fCode}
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
                            )
                        )}

                        {detailTab === 'recorrido' && (() => {
                            const eventosLimpios = recorridoData.recorrido.filter(
                                (ev) => ev.tipo !== 'AUDITORIA_DOC'
                            );
                            return eventosLimpios.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-zinc-400 py-4">
                                    No existen eventos de trazabilidad registrados aún.
                                </p>
                            ) : (
                                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                                    {eventosLimpios.map((ev, idx) => (
                                        <div key={`${ev.documento_uuid}-${ev.fecha}-${idx}`} className="py-3 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start justify-between gap-2">
                                            <div>
                                                <div className="text-xs text-slate-500 dark:text-zinc-400">
                                                    {ev.documento_titulo} · {ev.actor}
                                                </div>
                                                <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5">
                                                    {ev.accion}
                                                </div>
                                                {ev.detalle && (
                                                    <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                                                        {ev.detalle}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="flex flex-col md:items-end gap-1 shrink-0 text-xs text-slate-500 dark:text-zinc-400">
                                                <span>
                                                    {new Date(ev.fecha).toLocaleDateString()} · {new Date(ev.fecha).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                                {ev.firma_code && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onVerifyCode(ev.firma_code!)}
                                                        className="font-mono font-semibold text-[#0070f3] dark:text-blue-400 hover:underline"
                                                    >
                                                        {ev.firma_code}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            );
                        })()}
                    </div>
                </div>
            )}
            </div>
        </div>
    );
};
