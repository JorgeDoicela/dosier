import React, { useEffect, useState } from 'react';
import { getCumplimientoEvento, type CalendarioCumplimiento } from '../../../services/calendarioService';

interface EventoCumplimientoSectionProps {
    uuidEvento: string;
    codigoPlantilla?: string | null;
}

const getEstadoDotClass = (estado: string): string => {
    const e = estado.toLowerCase();
    if (e === 'completado' || e === 'entregado') return 'bg-emerald-500';
    if (e === 'vencido') return 'bg-rose-500';
    if (e.includes('progreso') || e.includes('borrador')) return 'bg-[#0070f3]';
    return 'bg-amber-500';
};

export const EventoCumplimientoSection: React.FC<EventoCumplimientoSectionProps> = ({
    uuidEvento,
    codigoPlantilla,
}) => {
    const [data, setData] = useState<CalendarioCumplimiento | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!codigoPlantilla || !uuidEvento) {
            setData(null);
            return;
        }
        let mounted = true;
        setLoading(true);
        getCumplimientoEvento(uuidEvento)
            .then(res => { if (mounted) setData(res); })
            .catch(() => { if (mounted) setData(null); })
            .finally(() => { if (mounted) setLoading(false); });
        return () => { mounted = false; };
    }, [uuidEvento, codigoPlantilla]);

    if (!codigoPlantilla) return null;

    return (
        <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    Seguimiento documental
                </h3>
                {data?.es_vencido && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                        Plazo vencido
                    </span>
                )}
            </div>

            {loading ? (
                <div className="space-y-2">
                    <div className="h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 animate-pulse" />
                    <div className="h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 animate-pulse" />
                </div>
            ) : !data ? (
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                    No se pudo cargar el estado de cumplimiento.
                </p>
            ) : (
                <>
                    <dl className="grid grid-cols-4 gap-2 text-center">
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                            <dt className="text-[10px] font-mono uppercase text-slate-500 dark:text-zinc-400">Entregados</dt>
                            <dd className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {data.total_entregados}
                            </dd>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                            <dt className="text-[10px] font-mono uppercase text-slate-500 dark:text-zinc-400">En borrador</dt>
                            <dd className="text-sm font-bold font-mono text-[#0070f3] dark:text-blue-400 mt-0.5">
                                {data.total_en_progreso}
                            </dd>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                            <dt className="text-[10px] font-mono uppercase text-slate-500 dark:text-zinc-400">Sin iniciar</dt>
                            <dd className="text-sm font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                                {data.total_pendientes}
                            </dd>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                            <dt className="text-[10px] font-mono uppercase text-slate-500 dark:text-zinc-400">Vencidos</dt>
                            <dd className="text-sm font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                                {data.total_vencidos}
                            </dd>
                        </div>
                    </dl>

                    {data.detalle.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                            Sin registros documentales asociados en el período actual.
                        </p>
                    ) : (
                        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 divide-y divide-slate-100 dark:divide-zinc-800 max-h-56 overflow-y-auto">
                            {data.detalle.map(item => (
                                <div key={item.clave} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                                            {item.nombre}
                                        </p>
                                        {item.subtitulo && (
                                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                                {item.subtitulo}
                                            </p>
                                        )}
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300 shrink-0">
                                        <span className={`w-1.5 h-1.5 rounded-full ${getEstadoDotClass(item.estado)}`} />
                                        {item.estado}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};
