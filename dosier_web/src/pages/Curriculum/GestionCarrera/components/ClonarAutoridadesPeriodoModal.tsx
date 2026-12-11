import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { carreraCurricularService } from '../../../../services/carreraCurricularService';
import type { PeriodoAcademicoDto } from '../../../../services/docenteAsignaturasService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';
import { useAuth } from '../../../../api/AuthContext';

interface ClonarAutoridadesPeriodoModalProps {
    isOpen: boolean;
    idPeriodoDestino: string;
    detallePeriodoDestino: string;
    esPeriodoDestinoActivo?: boolean;
    periodos: PeriodoAcademicoDto[];
    onClose: () => void;
    onCloned: () => Promise<void> | void;
}

export const ClonarAutoridadesPeriodoModal: React.FC<ClonarAutoridadesPeriodoModalProps> = ({
    isOpen,
    idPeriodoDestino,
    detallePeriodoDestino,
    esPeriodoDestinoActivo = false,
    periodos,
    onClose,
    onCloned
}) => {
    const { addToast } = useNotifications();
    const { refreshUser } = useAuth();

    const periodosOrigen = useMemo(
        () => periodos.filter(p => p.id_periodo !== idPeriodoDestino),
        [periodos, idPeriodoDestino]
    );

    const [idPeriodoOrigen, setIdPeriodoOrigen] = useState<string>('');
    const [sobrescribirExistentes, setSobrescribirExistentes] = useState<boolean>(false);
    const [confirmarSobrescrituraActiva, setConfirmarSobrescrituraActiva] = useState<boolean>(false);
    const [origenCount, setOrigenCount] = useState<number | null>(null);
    const [loadingOrigen, setLoadingOrigen] = useState<boolean>(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const activo = periodosOrigen.find(p => p.es_activo);
        setIdPeriodoOrigen(activo?.id_periodo || periodosOrigen[0]?.id_periodo || '');
        setSobrescribirExistentes(false);
        setConfirmarSobrescrituraActiva(false);
    }, [isOpen, periodosOrigen]);

    useEffect(() => {
        if (!isOpen || !idPeriodoOrigen) {
            setOrigenCount(null);
            return;
        }
        let active = true;
        setLoadingOrigen(true);
        carreraCurricularService
            .getAutoridadesPorPeriodo(idPeriodoOrigen)
            .then(data => {
                if (!active) return;
                setOrigenCount(data.total_configuradas_periodo);
            })
            .catch(() => {
                if (!active) return;
                setOrigenCount(null);
            })
            .finally(() => {
                if (active) setLoadingOrigen(false);
            });
        return () => {
            active = false;
        };
    }, [isOpen, idPeriodoOrigen]);

    if (!isOpen) return null;

    const handleClose = () => {
        if (submitting) return;
        onClose();
    };

    const requiereConfirmacionActiva = esPeriodoDestinoActivo && sobrescribirExistentes;
    const origenSinDatos = origenCount !== null && origenCount === 0;
    const canSubmit =
        Boolean(idPeriodoOrigen) &&
        !submitting &&
        !loadingOrigen &&
        !origenSinDatos &&
        (!requiereConfirmacionActiva || confirmarSobrescrituraActiva);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!idPeriodoOrigen) {
            addToast('Período requerido', 'Seleccione el período origen desde el cual copiar.', 'warning');
            return;
        }
        if (!canSubmit) return;

        setSubmitting(true);
        try {
            const res = await carreraCurricularService.clonarAutoridadesPeriodo({
                id_periodo_origen: idPeriodoOrigen,
                id_periodo_destino: idPeriodoDestino,
                sobrescribir_existentes: sobrescribirExistentes,
                confirmar_reemplazo_propio: requiereConfirmacionActiva ? confirmarSobrescrituraActiva : false
            });

            if (esPeriodoDestinoActivo && res.sincronizo_rbac) {
                await refreshUser().catch(() => {});
            }

            addToast(
                'Autoridades copiadas',
                `Se copiaron ${res.total_copiadas} designaciones hacia ${detallePeriodoDestino || idPeriodoDestino}` +
                    (res.total_omitidas > 0 ? ` (${res.total_omitidas} omitidas).` : '.'),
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
                            {esPeriodoDestinoActivo ? ' · Período activo' : ''}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={submitting}
                        aria-label="Cerrar ventana"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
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
                        {loadingOrigen ? (
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                Verificando designaciones disponibles en el período origen...
                            </p>
                        ) : origenCount !== null ? (
                            <p
                                className={`text-[11px] ${
                                    origenCount === 0
                                        ? 'text-amber-700 dark:text-amber-400 font-medium'
                                        : 'text-slate-500 dark:text-zinc-400'
                                }`}
                            >
                                {origenCount === 0
                                    ? 'Este período no tiene designaciones propias configuradas para copiar.'
                                    : `${origenCount} designaciones propias disponibles (carreras o funcionarios inactivos se omitirán automáticamente).`}
                            </p>
                        ) : null}
                    </div>

                    <label className="inline-flex items-start gap-2.5 text-xs text-text-main cursor-pointer select-none pt-1">
                        <input
                            type="checkbox"
                            checked={sobrescribirExistentes}
                            onChange={e => {
                                setSobrescribirExistentes(e.target.checked);
                                setConfirmarSobrescrituraActiva(false);
                            }}
                            className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer"
                        />
                        <span>
                            Sobrescribir cargos que ya estén parametrizados en el período destino
                        </span>
                    </label>

                    {esPeriodoDestinoActivo && (
                        <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-zinc-900 space-y-2 text-xs text-amber-900 dark:text-amber-300">
                            <p>
                                El destino corresponde al período académico activo. Las designaciones copiadas sincronizarán de inmediato los permisos RBAC vigentes.
                            </p>
                            {requiereConfirmacionActiva && (
                                <label className="flex items-start gap-2.5 font-medium cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={confirmarSobrescrituraActiva}
                                        onChange={e => setConfirmarSobrescrituraActiva(e.target.checked)}
                                        className="mt-0.5 w-4 h-4 rounded border-amber-400 accent-[#0070f3] cursor-pointer"
                                    />
                                    <span>
                                        Confirmo sobrescribir las autoridades vigentes y revocar los roles RBAC de quienes sean reemplazados.
                                    </span>
                                </label>
                            )}
                        </div>
                    )}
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
                        disabled={!canSubmit}
                        className="btn-brand disabled:opacity-40"
                    >
                        {submitting ? 'Copiando...' : 'Copiar autoridades'}
                    </button>
                </div>
            </div>
        </div>
    );
};
