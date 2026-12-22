import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
    carreraCurricularService,
    type CandidatoCoordinadorDto,
    type CargoCurricularTipo
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';
import { useAuth } from '../../../../api/AuthContext';

interface DesignarCoordinadorModalProps {
    isOpen: boolean;
    idCarrera?: number | null;
    nombreCarrera?: string;
    cargoCurricular?: CargoCurricularTipo;
    idPeriodo?: string | null;
    detallePeriodo?: string | null;
    esPeriodoActivo?: boolean;
    coordinadorActualSigafi?: string | null;
    coordinadorActualEsHeredado?: boolean;
    onClose: () => void;
    onDesignated: () => Promise<void> | void;
}

const CARGO_LABELS: Record<CargoCurricularTipo, string> = {
    RECTOR: 'Rector',
    VICERRECTOR: 'Vicerrector Académico',
    COORD_ACADEMICO: 'Coordinador Académico',
    COORD_CARRERA: 'Coordinador de Carrera'
};

const formatCargoLabel = (cargo: string): string => {
    const key = cargo.toUpperCase() as CargoCurricularTipo;
    return CARGO_LABELS[key] || cargo;
};

export const DesignarCoordinadorModal: React.FC<DesignarCoordinadorModalProps> = ({
    isOpen,
    idCarrera = null,
    nombreCarrera = '',
    cargoCurricular = 'COORD_CARRERA',
    idPeriodo = null,
    detallePeriodo = null,
    esPeriodoActivo = true,
    coordinadorActualSigafi,
    coordinadorActualEsHeredado = false,
    onClose,
    onDesignated
}) => {
    const { addToast } = useNotifications();
    const { refreshUser } = useAuth();

    const [query, setQuery] = useState('');
    const [candidatos, setCandidatos] = useState<CandidatoCoordinadorDto[]>([]);
    const [loading, setLoading] = useState(false);
    const [selected, setSelected] = useState<CandidatoCoordinadorDto | null>(null);
    const [confirmarTransferencia, setConfirmarTransferencia] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;

        let active = true;
        const timer = setTimeout(() => {
            setLoading(true);
            carreraCurricularService
                .buscarCandidatosCoordinador(query, idPeriodo)
                .then(list => {
                    if (!active) return;
                    setCandidatos(list);
                })
                .catch(() => {
                    if (!active) return;
                    addToast('Error de búsqueda', 'No se pudo consultar el directorio de docentes y funcionarios.', 'error');
                })
                .finally(() => {
                    if (active) setLoading(false);
                });
        }, 180);

        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [isOpen, query, idPeriodo, addToast]);

    useEffect(() => {
        if (isOpen) {
            setQuery('');
            setSelected(null);
            setConfirmarTransferencia(false);
        }
    }, [isOpen, idCarrera, cargoCurricular, idPeriodo]);

    if (!isOpen) return null;

    const handleClose = () => {
        if (submitting) return;
        onClose();
    };

    const cargoLabel = CARGO_LABELS[cargoCurricular];
    const contextoDescripcion =
        cargoCurricular === 'COORD_CARRERA'
            ? nombreCarrera
            : 'Nivel Institucional';
    const periodoTexto = detallePeriodo || idPeriodo || 'Período activo';

    const getConflictoSoD = (cand: CandidatoCoordinadorDto | null): string | null => {
        if (!cand || !Array.isArray(cand.cargos_actuales)) return null;
        const incompatible = cand.cargos_actuales.find(
            c => c.toUpperCase() !== cargoCurricular
        );
        return incompatible ? formatCargoLabel(incompatible) : null;
    };

    const selectedIsActualExplicito =
        Boolean(selected) &&
        Boolean(coordinadorActualSigafi) &&
        !coordinadorActualEsHeredado &&
        selected!.id_sigafi.toLowerCase() === coordinadorActualSigafi!.toLowerCase();

    const selectedConflictoSoD = getConflictoSoD(selected);

    const requiereConfirmacionVicerrector =
        (cargoCurricular === 'VICERRECTOR' || cargoCurricular === 'COORD_ACADEMICO') &&
        esPeriodoActivo &&
        Boolean(selected) &&
        Boolean(coordinadorActualSigafi) &&
        selected!.id_sigafi.toLowerCase() !== coordinadorActualSigafi!.toLowerCase();

    const canSubmit =
        Boolean(selected) &&
        !submitting &&
        !selectedIsActualExplicito &&
        !selectedConflictoSoD &&
        (!requiereConfirmacionVicerrector || confirmarTransferencia);

    const handleConfirm = async () => {
        if (!selected || !canSubmit) return;
        setSubmitting(true);
        try {
            await carreraCurricularService.designarAutoridadPeriodo({
                id_periodo: idPeriodo || null,
                cargo_curricular: cargoCurricular,
                id_carrera: cargoCurricular === 'COORD_CARRERA' ? idCarrera : null,
                id_sigafi: selected.id_sigafi,
                nombre_completo: selected.nombre_completo,
                confirmar_reemplazo_propio: requiereConfirmacionVicerrector ? confirmarTransferencia : false
            });

            if (esPeriodoActivo && (cargoCurricular === 'VICERRECTOR' || cargoCurricular === 'COORD_ACADEMICO')) {
                await refreshUser().catch(() => {});
            }

            addToast(
                'Autoridad designada',
                esPeriodoActivo
                    ? `${selected.nombre_completo} fue designado como ${cargoLabel} (${contextoDescripcion}) con permisos RBAC sincronizados.`
                    : `${selected.nombre_completo} fue parametrizado como ${cargoLabel} para el período ${periodoTexto}.`,
                'success'
            );
            await onDesignated();
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error ||
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'No se pudo completar la designación.';
            addToast('Error al designar', msg, 'error');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="designar-coord-modal-title"
        >
            <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                <div className="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                    <div>
                        <h2
                            id="designar-coord-modal-title"
                            className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                        >
                            Designar {cargoLabel}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            {contextoDescripcion} · {periodoTexto}
                            {esPeriodoActivo
                                ? ' · Sincroniza autoridad y rol RBAC.'
                                : ' · Solo parametrización del período (no altera RBAC vigente).'}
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

                <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                    <div className="relative">
                        <Search
                            size={15}
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                            type="text"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder="Buscar por nombre, cédula o correo institucional..."
                            className="input-vercel !pl-10 !pr-9 !py-2 !text-xs"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                aria-label="Limpiar búsqueda"
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800">
                    {loading ? (
                        <div className="p-6 space-y-3">
                            <div className="h-10 rounded-lg bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                            <div className="h-10 rounded-lg bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                            <div className="h-10 rounded-lg bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                        </div>
                    ) : candidatos.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                            No se encontraron docentes o funcionarios para la búsqueda ingresada.
                        </div>
                    ) : (
                        candidatos.map(c => {
                            const isSelected = selected?.id_sigafi === c.id_sigafi;
                            const isActual =
                                Boolean(coordinadorActualSigafi) &&
                                c.id_sigafi.toLowerCase() === coordinadorActualSigafi?.toLowerCase();
                            const conflicto = getConflictoSoD(c);
                            const cargosInst = (c.cargos_actuales || []).filter(
                                cg => cg.toUpperCase() !== 'COORD_CARRERA'
                            );

                            return (
                                <button
                                    key={c.id_sigafi}
                                    type="button"
                                    onClick={() => {
                                        setSelected(c);
                                        setConfirmarTransferencia(false);
                                    }}
                                    className={`w-full text-left px-6 py-3.5 transition-colors cursor-pointer flex items-start justify-between gap-4 ${
                                        isSelected
                                            ? 'bg-blue-50 dark:bg-zinc-900'
                                            : 'bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-900'
                                    }`}
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className={`text-xs font-semibold ${
                                                    isSelected
                                                        ? 'text-[#0070f3] dark:text-blue-400'
                                                        : 'text-slate-900 dark:text-zinc-100'
                                                }`}
                                            >
                                                {c.nombre_completo}
                                            </span>
                                            {isActual && (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    {coordinadorActualEsHeredado ? 'Actual (respaldo)' : 'Actual'}
                                                </span>
                                            )}
                                            {conflicto && (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                    Incompatible ({conflicto})
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                                            {c.id_sigafi}
                                            {c.email_institucional ? ` · ${c.email_institucional}` : ''}
                                        </div>
                                        {cargosInst.length > 0 && (
                                            <div className="text-[11px] text-slate-600 dark:text-zinc-400">
                                                Cargo en período: {cargosInst.map(formatCargoLabel).join(', ')}
                                            </div>
                                        )}
                                        {c.carreras_actuales.length > 0 && (
                                            <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                                                Coordina: {c.carreras_actuales.join(', ')}
                                            </div>
                                        )}
                                    </div>
                                    <span
                                        className={`mt-1 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                                            isSelected
                                                ? 'border-[#0070f3] bg-[#0070f3]'
                                                : 'border-slate-300 dark:border-zinc-700'
                                        }`}
                                    >
                                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                                    </span>
                                </button>
                            );
                        })
                    )}
                </div>

                {(selectedConflictoSoD || selectedIsActualExplicito || requiereConfirmacionVicerrector) && (
                    <div className="px-6 py-3 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 space-y-2 shrink-0 text-xs">
                        {selectedConflictoSoD && (
                            <p className="text-amber-700 dark:text-amber-400 font-medium">
                                Segregación de funciones: este funcionario ya ocupa el cargo de {selectedConflictoSoD} en el período. Reasigne ese cargo primero para evitar acumulación en la cadena de aprobación del PEA.
                            </p>
                        )}
                        {selectedIsActualExplicito && (
                            <p className="text-slate-600 dark:text-zinc-400">
                                Esta persona ya es el titular oficial de {cargoLabel} en el período seleccionado.
                            </p>
                        )}
                        {requiereConfirmacionVicerrector && !selectedConflictoSoD && (
                            <label className="flex items-start gap-2.5 text-amber-800 dark:text-amber-300 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={confirmarTransferencia}
                                    onChange={e => setConfirmarTransferencia(e.target.checked)}
                                    className="mt-0.5 w-4 h-4 rounded border-amber-400 accent-[#0070f3] cursor-pointer"
                                />
                                <span>
                                    Confirmo la transferencia del cargo de {CARGO_LABELS[cargoCurricular]} en el período activo. Esto revocará inmediatamente el rol del titular anterior y lo asignará al nuevo designado.
                                </span>
                            </label>
                        )}
                    </div>
                )}

                <div className="flex items-center justify-end gap-2 px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 shrink-0">
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={submitting}
                        className="btn-vercel-secondary"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={!canSubmit}
                        className="btn-brand disabled:opacity-40"
                    >
                        {submitting ? 'Designando...' : 'Confirmar designación'}
                    </button>
                </div>
            </div>
        </div>
    );
};
