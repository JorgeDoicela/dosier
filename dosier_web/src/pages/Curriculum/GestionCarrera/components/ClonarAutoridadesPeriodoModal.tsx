import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { carreraCurricularService } from '../../../../services/carreraCurricularService';
import type { PeriodoAcademicoDto } from '../../../../services/docenteAsignaturasService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';

interface ClonarAutoridadesPeriodoModalProps {
    isOpen: boolean;
    idPeriodoDestino: string;
    detallePeriodoDestino: string;
    periodos: PeriodoAcademicoDto[];
    onClose: () => void;
    onCloned: () => Promise<void> | void;
}

export const ClonarAutoridadesPeriodoModal: React.FC<ClonarAutoridadesPeriodoModalProps> = ({
    isOpen,
    idPeriodoDestino,
    detallePeriodoDestino,
    periodos,
    onClose,
    onCloned
}) => {
    const { addToast } = useNotifications();

    const periodosOrigen = useMemo(
        () => periodos.filter(p => p.id_periodo !== idPeriodoDestino),
        [periodos, idPeriodoDestino]
    );

    const [idPeriodoOrigen, setIdPeriodoOrigen] = useState<string>('');
    const [sobrescribirExistentes, setSobrescribirExistentes] = useState<boolean>(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const activo = periodosOrigen.find(p => p.es_activo);
        setIdPeriodoOrigen(activo?.id_periodo || periodosOrigen[0]?.id_periodo || '');
        setSobrescribirExistentes(false);
    }, [isOpen, periodosOrigen]);

    if (!isOpen) return null;

    const handleClose = () => {
        if (submitting) return;
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!idPeriodoOrigen) {
            addToast('Período requerido', 'Seleccione el período origen desde el cual copiar.', 'warning');
            return;
        }

        setSubmitting(true);
        try {
            const res = await carreraCurricularService.clonarAutoridadesPeriodo({
                id_periodo_origen: idPeriodoOrigen,
                id_periodo_destino: idPeriodoDestino,
                sobrescribir_existentes: sobrescribirExistentes
            });

            addToast(
                'Autoridades copiadas',
                `Se copiaron ${res.total_copiadas} designaciones hacia ${detallePeriodoDestino || idPeriodoDestino}` +
                    (res.total_omitidas > 0 ? ` (${res.total_omitidas} ya configuradas se mantuvieron).` : '.'),
                'success'
            );
            await onCloned();
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error ||
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'No se pudieron copiar las autoridades del período seleccionado.';
            addToast('Error al copiar autoridades', msg, 'error');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clonar-autoridades-modal-title"
        >
            <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                <div className="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                    <div>
                        <h2
                            id="clonar-autoridades-modal-title"
                            className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                        >
                            Copiar autoridades de otro período
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            Destino: {detallePeriodoDestino || idPeriodoDestino}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={submitting}
                        aria-label="Cerrar ventana"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form id="clonar-autoridades-form" onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
                    <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-text-main">
                            Período origen *
                        </label>
                        <GeistSelect
                            value={idPeriodoOrigen}
                            onChange={val => setIdPeriodoOrigen(String(val))}
                            options={periodosOrigen.map(p => ({
                                value: p.id_periodo,
                                label: p.es_activo
                                    ? `${p.detalle || p.id_periodo} (${p.id_periodo} · Vigente)`
                                    : `${p.detalle || p.id_periodo} (${p.id_periodo})`
                            }))}
                            placeholder="Seleccionar período origen..."
                        />
                    </div>

                    <label className="inline-flex items-start gap-2.5 text-xs text-text-main cursor-pointer select-none pt-1">
                        <input
                            type="checkbox"
                            checked={sobrescribirExistentes}
                            onChange={e => setSobrescribirExistentes(e.target.checked)}
                            className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer"
                        />
                        <span>
                            Sobrescribir cargos que ya estén parametrizados en el período destino
                        </span>
                    </label>
                </form>

                <div className="flex items-center justify-end gap-2 px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800">
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={submitting}
                        className="btn-vercel-secondary"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        form="clonar-autoridades-form"
                        disabled={submitting || !idPeriodoOrigen}
                        className="btn-brand disabled:opacity-40"
                    >
                        {submitting ? 'Copiando...' : 'Copiar autoridades'}
                    </button>
                </div>
            </div>
        </div>
    );
};
