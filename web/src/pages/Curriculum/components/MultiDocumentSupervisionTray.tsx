import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import {
    documentPortfolioService,
    type PortfolioTrayItem,
    type PortfolioTemplateAnalytics,
} from '../../../services/documentPortfolioService';
import { buildWorkspacePath } from '../../../core/documents/templateUrl';
import { useNotifications } from '../../../api/NotificationsContext';
import { cleanTemplateTitle } from '../Expediente/expedienteUtils';
import { BatchDownloadBar } from '../../../components/Common/BatchDownloadBar';
import { useBatchSelection } from '../../../hooks/useBatchSelection';

const getStateMeta = (state: string) => {
    const s = (state || '').toLowerCase();
    if (s === 'aprobado' || s === 'publicado') {
        return { label: 'Aprobado', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' };
    }
    if (s === 'observado') {
        return { label: 'Observado', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' };
    }
    if (s === 'enrevision' || s === 'corregido' || s === 'revisadocoord' || s === 'revisadoacad') {
        const labels: Record<string, string> = {
            enrevision: 'En revisión',
            corregido: 'Corregido',
            revisadocoord: 'Aval de carrera',
            revisadoacad: 'Aval académico',
        };
        return { label: labels[s] || state, dot: 'bg-[#0070f3]', text: 'text-[#0070f3] dark:text-blue-400' };
    }
    return { label: state || 'Borrador', dot: 'bg-slate-400', text: 'text-slate-600 dark:text-zinc-300' };
};

const formatScopeLabel = (scopeType: string): string => {
    switch ((scopeType || '').toUpperCase()) {
        case 'ASIGNATURA':
            return 'Asignatura';
        case 'DOCENTE':
            return 'Docente';
        case 'CARRERA':
            return 'Carrera';
        case 'INSTITUCIONAL':
            return 'Institucional';
        default:
            return scopeType || 'General';
    }
};

export const MultiDocumentSupervisionTray: React.FC = () => {
    const navigate = useNavigate();
    const { showToast } = useNotifications();

    const [analytics, setAnalytics] = useState<PortfolioTemplateAnalytics[]>([]);
    const [items, setItems] = useState<PortfolioTrayItem[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<string>('');
    const [selectedState, setSelectedState] = useState<string>('');
    const [search, setSearch] = useState<string>('');
    const [loading, setLoading] = useState(true);

    const filteredItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return items;
        return items.filter((item) =>
            [
                item.title,
                item.template_name,
                item.nombre_asignatura,
                item.nombre_carrera,
                item.nombre_docente,
                item.id_periodo,
            ]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q))
        );
    }, [items, search]);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const [an, tray] = await Promise.all([
                documentPortfolioService.getPortfolioAnalytics(),
                documentPortfolioService.getPortfolioTray({
                    templateCode: selectedTemplate || undefined,
                    workflowState: selectedState || undefined,
                }),
            ]);
            setAnalytics(an);
            setItems(tray);
        } catch {
            showToast({
                title: 'Error al consultar portafolio',
                body: 'No se pudo cargar la bandeja multi-documento.',
                type: 'error',
            });
        } finally {
            setLoading(false);
        }
    }, [selectedTemplate, selectedState, showToast]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const batch = useBatchSelection({
        visibleUuids: useMemo(() => filteredItems.map(i => i.uuid).filter(Boolean), [filteredItems]),
        totalMatchingCount: filteredItems.length,
        filterKey: `${selectedTemplate}|${selectedState}|${search}`
    });

    return (
        <div className="space-y-6">
            {/* Matriz compacta de cumplimiento CACES por tipo de documento */}
            {analytics.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                                <th className="py-2.5 px-4">Tipo de documento</th>
                                <th className="py-2.5 px-4">Ámbito</th>
                                <th className="py-2.5 px-4 text-right">Total</th>
                                <th className="py-2.5 px-4 text-right">Borrador</th>
                                <th className="py-2.5 px-4 text-right">En revisión</th>
                                <th className="py-2.5 px-4 text-right">Observado</th>
                                <th className="py-2.5 px-4 text-right">Aprobado</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                            {analytics.map((row) => (
                                <tr
                                    key={row.template_code}
                                    onClick={() => setSelectedTemplate((prev) => (prev === row.template_code ? '' : row.template_code))}
                                    className={`cursor-pointer transition-colors ${
                                        selectedTemplate === row.template_code
                                            ? 'bg-blue-50/70 dark:bg-blue-950/30 font-semibold'
                                            : 'hover:bg-slate-50/60 dark:hover:bg-zinc-900/60'
                                    }`}
                                >
                                    <td className="py-2.5 px-4 text-slate-900 dark:text-zinc-100">{cleanTemplateTitle(row.template_name)}</td>
                                    <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-zinc-400">{formatScopeLabel(row.scope_type)}</td>
                                    <td className="py-2.5 px-4 text-right font-mono text-slate-700 dark:text-zinc-200">{row.total}</td>
                                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 dark:text-zinc-400">{row.borrador}</td>
                                    <td className="py-2.5 px-4 text-right font-mono text-[#0070f3] dark:text-blue-400">{row.en_revision}</td>
                                    <td className="py-2.5 px-4 text-right font-mono text-amber-700 dark:text-amber-400">{row.observado}</td>
                                    <td className="py-2.5 px-4 text-right font-mono text-emerald-700 dark:text-emerald-400">{row.aprobado}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Filtros planos sin cajas encapsuladas */}
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar por documento, asignatura, docente o carrera..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:border-[#0070f3]"
                    />
                </div>

                <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    Documento:
                </span>
                <select
                    value={selectedTemplate}
                    onChange={(e) => setSelectedTemplate(e.target.value)}
                    aria-label="Filtrar por tipo de documento"
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0070f3] cursor-pointer"
                >
                    <option value="">Todos los documentos</option>
                    {analytics.map((a) => (
                        <option key={a.template_code} value={a.template_code}>
                            {cleanTemplateTitle(a.template_name)}
                        </option>
                    ))}
                </select>

                <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500 ml-2">
                    Estado:
                </span>
                {['', 'Borrador', 'EnRevision', 'Observado', 'Aprobado'].map((st) => (
                    <button
                        key={st || 'all'}
                        type="button"
                        onClick={() => setSelectedState(st)}
                        className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                            selectedState === st
                                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 font-medium'
                        }`}
                    >
                        {st === '' ? 'Todos' : st === 'EnRevision' ? 'En revisión' : st}
                    </button>
                ))}
            </div>

            {/* Barra de selección y descarga en lote */}
            {!loading && filteredItems.length > 0 && (
                <BatchDownloadBar
                    totalMatchingCount={filteredItems.length}
                    effectiveCount={batch.effectiveCount}
                    allMatchingFilter={batch.allMatchingFilter}
                    selectedUuids={batch.selectedUuidList}
                    resolvedFilterUuids={filteredItems.map(i => i.uuid).filter(Boolean)}
                    isAllVisibleSelected={batch.isAllVisibleSelected}
                    onToggleAllVisible={batch.toggleAllVisible}
                    onSelectAllMatching={batch.selectAllMatching}
                    onClearSelection={batch.clearSelection}
                    filterPayload={{
                        template_code: selectedTemplate || null,
                        estado: selectedState || null,
                        search: search.trim() || null
                    }}
                />
            )}

            {/* Tabla de instancias documentales */}
            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                            <th className="py-3 px-3 w-8">
                                <input
                                    type="checkbox"
                                    aria-label="Seleccionar todos visibles"
                                    checked={batch.isAllVisibleSelected}
                                    onChange={batch.toggleAllVisible}
                                    className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3]"
                                />
                            </th>
                            <th className="py-3 px-4">Documento</th>
                            <th className="py-3 px-4">Contexto</th>
                            <th className="py-3 px-4">Estado</th>
                            <th className="py-3 px-4">Firmas</th>
                            <th className="py-3 px-4 text-right">Acción</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {loading ? (
                            <tr>
                                <td colSpan={6} className="py-6 px-4 text-xs text-slate-500 dark:text-zinc-400">
                                    Cargando instancias del portafolio...
                                </td>
                            </tr>
                        ) : filteredItems.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="py-6 px-4 text-xs text-slate-500 dark:text-zinc-400">
                                    No existen documentos registrados para los filtros seleccionados.
                                </td>
                            </tr>
                        ) : (
                            filteredItems.map((item) => {
                                const st = getStateMeta(item.workflow_state);
                                return (
                                    <tr key={item.uuid} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors">
                                        <td className="py-3.5 px-3">
                                            <input
                                                type="checkbox"
                                                aria-label={`Seleccionar ${cleanTemplateTitle(item.template_name)}`}
                                                checked={batch.isSelected(item.uuid)}
                                                onChange={() => batch.toggleOne(item.uuid)}
                                                className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3]"
                                            />
                                        </td>
                                        <td className="py-3.5 px-4">
                                            <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                                {cleanTemplateTitle(item.title || item.template_name)}
                                            </div>
                                            <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                                                {cleanTemplateTitle(item.template_name)}{item.sequence_number > 1 ? ` · #${item.sequence_number}` : ''}
                                            </div>
                                        </td>
                                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-zinc-300">
                                            {[item.nombre_asignatura, item.nombre_carrera, item.nombre_docente, item.id_periodo]
                                                .filter(Boolean)
                                                .join(' · ') || item.scope_type}
                                        </td>
                                        <td className="py-3.5 px-4">
                                            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${st.text}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                                                <span>{st.label}</span>
                                            </span>
                                        </td>
                                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-zinc-400">
                                            {item.firmas_completadas} / {item.firmas_requeridas}
                                        </td>
                                        <td className="py-3.5 px-4 text-right">
                                            <button
                                                type="button"
                                                onClick={() => navigate(buildWorkspacePath(item.template_code, item.uuid, '', '/documentacion'))}
                                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                            >
                                                Abrir
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
