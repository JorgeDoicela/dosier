import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { descargarLotePeas, type BatchExportFormat, type DescargaLotePeaPayload } from '../../services/peaService';
import { useNotifications } from '../../api/NotificationsContext';

export interface BatchDownloadBarProps {
    totalMatchingCount: number;
    effectiveCount: number;
    allMatchingFilter: boolean;
    selectedUuids: string[];
    /**
     * Cuando la vista aplica filtros compuestos en cliente (p. ej. pestañas "listos", "proceso",
     * semestre o combinación de estados), pasar los UUIDs exactos que cumplen el filtro actual
     * para garantizar que "Descargar todos según el filtro" descargue exactamente lo visible.
     */
    resolvedFilterUuids?: string[];
    isAllVisibleSelected: boolean;
    onToggleAllVisible: () => void;
    onSelectAllMatching: () => void;
    onClearSelection: () => void;
    filterPayload: Omit<DescargaLotePeaPayload, 'formato' | 'all_matching_filter' | 'uuids'>;
}

export const BatchDownloadBar: React.FC<BatchDownloadBarProps> = ({
    totalMatchingCount,
    effectiveCount,
    allMatchingFilter,
    selectedUuids,
    resolvedFilterUuids,
    isAllVisibleSelected,
    onToggleAllVisible,
    onSelectAllMatching,
    onClearSelection,
    filterPayload
}) => {
    const { addToast } = useNotifications();
    const [formato, setFormato] = useState<BatchExportFormat>('zip');
    const [downloading, setDownloading] = useState(false);

    if (totalMatchingCount === 0) return null;

    const handleDownload = async () => {
        if (effectiveCount === 0) {
            // Si el usuario pulsa descargar lote sin marcar uno por uno, descargamos todos según filtro actual
            onSelectAllMatching();
        }
        const useAllFilter = allMatchingFilter || effectiveCount === 0;
        const hasResolvedFilterUuids = Array.isArray(resolvedFilterUuids);
        const targetUuids = useAllFilter
            ? (hasResolvedFilterUuids ? resolvedFilterUuids : [])
            : selectedUuids;
        const sendAllMatchingFlag = useAllFilter && !hasResolvedFilterUuids;

        setDownloading(true);
        try {
            const res = await descargarLotePeas({
                ...filterPayload,
                formato,
                all_matching_filter: sendAllMatchingFlag,
                uuids: targetUuids
            });
            addToast(
                'Descarga en lote lista',
                `Se generó ${res.fileName} (${res.totalDocumentos || effectiveCount || totalMatchingCount} documento(s)).`,
                'success'
            );
        } catch (err: any) {
            let msg = err?.message || 'No se pudo generar la descarga en lote.';
            const respData = err?.response?.data;
            if (respData instanceof Blob) {
                try {
                    const text = await respData.text();
                    const parsed = JSON.parse(text);
                    msg = parsed?.error || parsed?.message || msg;
                } catch {
                    // Mantener mensaje por defecto si el Blob no es JSON
                }
            } else if (respData?.error || respData?.message) {
                msg = respData.error || respData.message;
            }
            addToast('Error en descarga en lote', msg, 'error');
        } finally {
            setDownloading(false);
        }
    };

    return (
        <div className="rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-zinc-300 font-medium cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={isAllVisibleSelected}
                        onChange={onToggleAllVisible}
                        className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3]"
                    />
                    <span>
                        {effectiveCount > 0
                            ? `${effectiveCount} seleccionado${effectiveCount > 1 ? 's' : ''}`
                            : `Seleccionar visibles (${totalMatchingCount})`}
                    </span>
                </label>

                {!allMatchingFilter && totalMatchingCount > 0 && (
                    <button
                        type="button"
                        onClick={onSelectAllMatching}
                        className="text-[#0070f3] dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                        Seleccionar todos según el filtro ({totalMatchingCount})
                    </button>
                )}

                {allMatchingFilter && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>Todos los resultados del filtro ({totalMatchingCount})</span>
                    </span>
                )}

                {effectiveCount > 0 && (
                    <button
                        type="button"
                        onClick={onClearSelection}
                        className="text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                    >
                        Limpiar
                    </button>
                )}
            </div>

            <div className="flex items-center gap-2">
                <select
                    aria-label="Formato de descarga en lote"
                    value={formato}
                    onChange={(e) => setFormato(e.target.value as BatchExportFormat)}
                    className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-[#0070f3]"
                >
                    <option value="zip">ZIP (PDFs individuales)</option>
                    <option value="pdf_consolidado">PDF consolidado</option>
                </select>

                <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownload}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5"
                >
                    {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    <span>
                        {downloading
                            ? 'Generando...'
                            : effectiveCount > 0
                                ? `Descargar lote (${effectiveCount})`
                                : `Descargar todos (${totalMatchingCount})`}
                    </span>
                </button>
            </div>
        </div>
    );
};
