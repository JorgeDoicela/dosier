import React, { useEffect, useMemo, useRef } from 'react';
import { Plus, Trash2, ChevronUp, ChevronDown, ArrowUp, ArrowDown } from 'lucide-react';
import type { CoWorkHandle } from '../../../../core/cowork/types';
import { CurriculumOutlineEditor } from './CurriculumOutlineEditor';

interface UnidadTematica {
    _uid?: string;
    num?: number;
    titulo: string;
    horasCD: number | string;
    horasAPE: number | string;
    horasTA: number | string;
    horasTotal?: number;
    contenidos: string;
    rdasRelacionados?: string[];
}

interface PeaContentsSectionProps {
    formData: any;
    cowork: CoWorkHandle;
    onUpdate: (field: string, value: any, meta?: { source?: 'local' | 'remote' }) => void;
    readOnly?: boolean;
    config?: any;
    onAdd?: (list: string, template: any) => void;
    onRemove?: (list: string, index: number) => void;
    onUpdateItem?: (list: string, index: number, field: string, value: any) => void;
}

export const PeaContentsSection: React.FC<PeaContentsSectionProps> = ({
    formData,
    cowork,
    onUpdate,
    readOnly = false,
    config
}) => {
    const isRemoteApplyingRef = useRef(false);
    const _displayTitle = config?.title || '6. CONTENIDOS DE LA ASIGNATURA';
    void _displayTitle;

    // Horas normadas oficiales de la asignatura en SIGAFI / Malla y desglose Sección 1
    const totalHorasOficial = Number(
        formData?.TotalHorasAsignatura ||
        formData?.total_horas_asignatura ||
        formData?.HorasTotales ||
        0
    );
    const objetivoCD = Number(formData?.HorasContactoDocente ?? formData?.horas_contacto_docente ?? 0);
    const objetivoAPE = Number(formData?.HorasPracticoExperimental ?? formData?.horas_practico_experimental ?? 0);
    const objetivoTA = Number(formData?.HorasAutonomo ?? formData?.horas_autonomo ?? 0);

    // RDAs de la asignatura disponibles para vinculación directa Unidad <-> RDA
    const rdasAsignaturaDisponibles: string[] = useMemo(() => {
        const raw =
            formData?.ResultadosAprendizaje ??
            formData?.resultados_aprendizaje ??
            formData?.RdasAsignatura ??
            formData?.rdas_asignatura;
        if (Array.isArray(raw)) {
            return raw
                .map((item: any) =>
                    typeof item === 'string'
                        ? item.trim()
                        : String(item?.descripcion ?? item?.Descripcion ?? item?.texto ?? item?.nombre ?? '').trim()
                )
                .filter(Boolean);
        }
        if (typeof raw === 'string' && raw.trim()) {
            const plain = raw
                .replace(/<\/(p|li|div|h[1-6])\s*>/gi, '\n')
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<[^<>]+>/g, '')
                .replace(/&nbsp;/gi, ' ')
                .replace(/&amp;/gi, '&')
                .replace(/&lt;/gi, '<')
                .replace(/&gt;/gi, '>');
            return plain
                .split(/\r?\n/)
                .map(s => s.replace(/^[-•*]\s*/, '').trim())
                .filter(Boolean);
        }
        return [];
    }, [
        formData?.ResultadosAprendizaje,
        formData?.resultados_aprendizaje,
        formData?.RdasAsignatura,
        formData?.rdas_asignatura
    ]);

    const rawUnidades: any[] = Array.isArray(formData?.Unidades) ? formData.Unidades : [];

    // Sincronización CRDT atómica vía Y.Map (cowork.ydoc) para colaboración concurrente en unidades
    useEffect(() => {
        const ydoc = cowork?.ydoc;
        if (!ydoc) return;
        const yMap = ydoc.getMap<string>('Unidades_CRDT_Map');
        const observer = (_evt: any, transaction: any) => {
            if (transaction?.local) return;
            const rawStr = yMap.get('payload');
            if (!rawStr) return;
            try {
                const parsed = JSON.parse(rawStr);
                if (Array.isArray(parsed)) {
                    isRemoteApplyingRef.current = true;
                    onUpdate('Unidades', parsed, { source: 'remote' });
                    setTimeout(() => { isRemoteApplyingRef.current = false; }, 0);
                }
            } catch {
                // Ignorar payload inválido
            }
        };
        yMap.observe(observer);
        return () => {
            yMap.unobserve(observer);
        };
    }, [cowork?.ydoc, onUpdate]);

    // Normalizar lista de unidades
    const unidades: UnidadTematica[] = useMemo(() => {
        if (rawUnidades.length === 0) {
            return [];
        }

        return rawUnidades.map((u, idx) => {
            const rawCd = u.horasCD ?? u.HorasCD ?? u.HorasDocencia ?? u['2'] ?? 0;
            const rawApe = u.horasAPE ?? u.HorasAPE ?? u.HorasPractica ?? u['3'] ?? 0;
            const rawTa = u.horasTA ?? u.HorasTA ?? u.HorasAutonomo ?? u['4'] ?? 0;

            const cd = typeof rawCd === 'string' ? rawCd : Number(rawCd) || 0;
            const ape = typeof rawApe === 'string' ? rawApe : Number(rawApe) || 0;
            const ta = typeof rawTa === 'string' ? rawTa : Number(rawTa) || 0;

            const numCd = Number.parseFloat(String(cd)) || 0;
            const numApe = Number.parseFloat(String(ape)) || 0;
            const numTa = Number.parseFloat(String(ta)) || 0;
            const total = Math.round((numCd + numApe + numTa) * 100) / 100;

            let conts = u.contenidos ?? u.Contenidos ?? u['1'] ?? '';
            if (Array.isArray(conts)) {
                conts = conts.join('\n');
            }

            const unitNum = idx + 1;
            const rawTit = String(u.titulo ?? u.Titulo ?? u.NombreUnidad ?? u['0'] ?? '');
            let cleanTit = rawTit;
            if (new RegExp(`^unidad\\s*\\d+$`, 'i').test(rawTit.trim())) {
                cleanTit = '';
            } else if (new RegExp(`^unidad\\s*\\d+\\s*[:\\-]?\\s*`, 'i').test(rawTit)) {
                cleanTit = rawTit.replace(new RegExp(`^unidad\\s*\\d+\\s*[:\\-]?\\s*`, 'i'), '');
            }

            const rawRdas = u.rdasRelacionados ?? u.rdas_relacionados ?? u.RdasRelacionados;
            const rdasRelacionados = Array.isArray(rawRdas)
                ? rawRdas.map(String).filter(Boolean)
                : [];

            return {
                _uid: typeof u._uid === 'string' && u._uid ? u._uid : `unit-${idx}`,
                num: unitNum,
                titulo: cleanTit,
                horasCD: cd,
                horasAPE: ape,
                horasTA: ta,
                horasTotal: total,
                contenidos: conts,
                rdasRelacionados
            };
        });
    }, [rawUnidades]);

    // Sumatorias matemáticas en tiempo real (global + por componente CD/APE/TA)
    const mathSummary = useMemo(() => {
        const sumCD = Math.round(unidades.reduce((acc, u) => acc + (Number.parseFloat(String(u.horasCD)) || 0), 0) * 100) / 100;
        const sumAPE = Math.round(unidades.reduce((acc, u) => acc + (Number.parseFloat(String(u.horasAPE)) || 0), 0) * 100) / 100;
        const sumTA = Math.round(unidades.reduce((acc, u) => acc + (Number.parseFloat(String(u.horasTA)) || 0), 0) * 100) / 100;
        const grandTotal = Math.round((sumCD + sumAPE + sumTA) * 100) / 100;
        const diff = totalHorasOficial > 0 ? Math.round((grandTotal - totalHorasOficial) * 100) / 100 : 0;

        const hasComponentTargets = (objetivoCD + objetivoAPE + objetivoTA) > 0;
        const cdMatched = !hasComponentTargets || Math.abs(sumCD - objetivoCD) < 0.01;
        const apeMatched = !hasComponentTargets || Math.abs(sumAPE - objetivoAPE) < 0.01;
        const taMatched = !hasComponentTargets || Math.abs(sumTA - objetivoTA) < 0.01;
        const totalMatched = totalHorasOficial > 0 && Math.abs(grandTotal - totalHorasOficial) < 0.01;
        const componentsMismatch = hasComponentTargets && (!cdMatched || !apeMatched || !taMatched);
        const isMatched = totalMatched && !componentsMismatch;

        return {
            sumCD,
            sumAPE,
            sumTA,
            grandTotal,
            diff,
            hasComponentTargets,
            cdMatched,
            apeMatched,
            taMatched,
            componentsMismatch,
            isMatched
        };
    }, [unidades, totalHorasOficial, objetivoCD, objetivoAPE, objetivoTA]);

    const commitUnidades = (nextList: UnidadTematica[]) => {
        const payload = nextList.map((u, i) => {
            const num = i + 1;
            const rawTitle = u.titulo || '';
            const trimmedTitle = rawTitle.trim();
            const fullTitle = trimmedTitle ? `UNIDAD ${num}: ${trimmedTitle}` : `UNIDAD ${num}:`;
            const cdNum = typeof u.horasCD === 'string' && u.horasCD.endsWith('.')
                ? u.horasCD
                : (Number.parseFloat(String(u.horasCD)) || 0);
            const apeNum = typeof u.horasAPE === 'string' && u.horasAPE.endsWith('.')
                ? u.horasAPE
                : (Number.parseFloat(String(u.horasAPE)) || 0);
            const taNum = typeof u.horasTA === 'string' && u.horasTA.endsWith('.')
                ? u.horasTA
                : (Number.parseFloat(String(u.horasTA)) || 0);
            const totalNum = Math.round(
                ((Number.parseFloat(String(u.horasCD)) || 0) +
                    (Number.parseFloat(String(u.horasAPE)) || 0) +
                    (Number.parseFloat(String(u.horasTA)) || 0)) * 100
            ) / 100;
            const rdas = Array.isArray(u.rdasRelacionados) ? u.rdasRelacionados : [];
            return {
                ...u,
                _uid: u._uid || `unit-${num}-${Date.now()}`,
                num,
                numero: num,
                orden: num,
                titulo: rawTitle,
                nombre: rawTitle,
                nombre_unidad: rawTitle,
                titulo_completo: fullTitle,
                encabezado_unidad: fullTitle,
                horasCD: cdNum,
                horasAPE: apeNum,
                horasTA: taNum,
                horasTotal: totalNum,
                rdasRelacionados: rdas,
                rdas_relacionados: rdas
            };
        });

        onUpdate('Unidades', payload);

        if (cowork?.ydoc && !isRemoteApplyingRef.current) {
            const yMap = cowork.ydoc.getMap<string>('Unidades_CRDT_Map');
            const serialized = JSON.stringify(payload);
            if (yMap.get('payload') !== serialized) {
                cowork.ydoc.transact(() => {
                    yMap.set('payload', serialized);
                });
            }
        }
    };

    const handleAddUnit = () => {
        if (readOnly) return;
        const nextNum = unidades.length + 1;
        const uid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `unit-${Date.now()}-${nextNum}`;
        const newUnit: UnidadTematica = {
            _uid: uid,
            num: nextNum,
            titulo: '',
            horasCD: 0,
            horasAPE: 0,
            horasTA: 0,
            horasTotal: 0,
            contenidos: '',
            rdasRelacionados: []
        };
        commitUnidades([...unidades, newUnit]);
    };

    const handleRemoveUnit = (idx: number) => {
        if (readOnly) return;
        commitUnidades(unidades.filter((_, i) => i !== idx));
    };

    const handleMoveUnit = (idx: number, direction: -1 | 1) => {
        if (readOnly) return;
        const target = idx + direction;
        if (target < 0 || target >= unidades.length) return;
        const next = [...unidades];
        [next[idx], next[target]] = [next[target], next[idx]];
        commitUnidades(next);
    };

    const handleToggleUnitRda = (idx: number, rdaText: string) => {
        if (readOnly) return;
        const updatedList = unidades.map((u, i) => {
            if (i !== idx) return u;
            const current = Array.isArray(u.rdasRelacionados) ? u.rdasRelacionados : [];
            const exists = current.includes(rdaText);
            return {
                ...u,
                rdasRelacionados: exists ? current.filter(r => r !== rdaText) : [...current, rdaText]
            };
        });
        commitUnidades(updatedList);
    };

    const handleUpdateUnit = (idx: number, field: keyof UnidadTematica, value: any) => {
        if (readOnly) return;
        const updatedList = unidades.map((u, i) => (i === idx ? { ...u, [field]: value } : u));
        commitUnidades(updatedList);
    };

    const handleAutoDistributeUnidadesHoras = () => {
        if (readOnly || unidades.length === 0) return;
        const count = unidades.length;
        const baseTotal = totalHorasOficial > 0 ? totalHorasOficial : (objetivoCD + objetivoAPE + objetivoTA > 0 ? objetivoCD + objetivoAPE + objetivoTA : 96);
        const targetCd = objetivoCD > 0 ? objetivoCD : Math.floor(baseTotal / 3);
        const targetApe = objetivoAPE > 0 ? objetivoAPE : Math.floor(baseTotal / 3);
        const targetTa = objetivoTA > 0 ? objetivoTA : (baseTotal - targetCd - targetApe);

        const distribute = (totalBucket: number) => {
            const baseVal = Math.floor(totalBucket / count);
            const rem = totalBucket % count;
            return Array.from({ length: count }, (_, i) => baseVal + (i < rem ? 1 : 0));
        };

        const cdDist = distribute(targetCd);
        const apeDist = distribute(targetApe);
        const taDist = distribute(targetTa);

        commitUnidades(
            unidades.map((u, i) => ({
                ...u,
                horasCD: cdDist[i],
                horasAPE: apeDist[i],
                horasTA: taDist[i]
            }))
        );
    };

    return (
        <div className="w-full space-y-6 sm:space-y-8 animate-fade-in font-sans">
            {/* 1. SECCIÓN DE UNIDADES DE ESTUDIO (SIN ANIDAMIENTO REDUNDANTE) */}
            <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-thin pb-2.5">
                    <h4 className="text-sm sm:text-base font-bold text-text-main uppercase tracking-wide">
                        Unidades de Estudio y Contenidos ({unidades.length})
                    </h4>
                </div>

                {/* LISTA DIRECTA DE TARJETAS DE UNIDAD */}
                <div className="space-y-4 sm:space-y-5">
                    {unidades.length === 0 ? (
                        <div className="p-8 text-center border border-dashed border-border-thin rounded-2xl bg-surface">
                            <p className="text-sm font-semibold text-text-dim">
                                No se han registrado unidades temáticas. {!readOnly && 'Haga clic en "+ Añadir Unidad de Estudio" para comenzar.'}
                            </p>
                        </div>
                    ) : (
                            unidades.map((u, idx) => (
                                <div
                                    key={u._uid || idx}
                                    className="rounded-xl border border-border-thin bg-surface shadow-xs overflow-hidden transition-all"
                                >
                                    {/* CABECERA DE LA UNIDAD: TÍTULO Y TOTAL DE HORAS */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-thin px-4 sm:px-5 py-3 sm:py-3.5 bg-bg-deep text-text-main">
                                        <div className="flex items-center gap-3 flex-1">
                                            <span className="shrink-0 font-bold text-text-main text-xs sm:text-sm uppercase tracking-wide">
                                                UNIDAD {u.num || idx + 1}:
                                            </span>
                                            <input
                                                type="text"
                                                value={u.titulo}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    const num = u.num || idx + 1;
                                                    const sanitized = val.replace(new RegExp(`^unidad\\s*${num}\\s*[:\\-]?\\s*`, 'i'), '');
                                                    handleUpdateUnit(idx, 'titulo', sanitized);
                                                }}
                                                disabled={readOnly}
                                                placeholder={`Nombre o tema de la Unidad ${u.num || idx + 1}`}
                                                className="w-full bg-surface border border-border-thin rounded-xl px-3.5 py-2 text-sm sm:text-base font-semibold text-text-main outline-none focus:border-text-main transition-colors placeholder:text-text-dim/40 placeholder:font-normal"
                                            />
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                            <span className="text-xs sm:text-sm font-medium text-text-dim mr-1">
                                                Total de horas por unidad: <strong className="font-mono text-text-main text-sm sm:text-base ml-1">{u.horasTotal || 0}</strong>
                                            </span>
                                            {!readOnly && unidades.length > 1 && (
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        disabled={idx === 0}
                                                        onClick={() => handleMoveUnit(idx, -1)}
                                                        className="p-1.5 rounded-lg text-text-dim hover:text-text-main hover:bg-surface disabled:opacity-30 transition-colors cursor-pointer"
                                                        title="Subir unidad"
                                                    >
                                                        <ArrowUp size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={idx === unidades.length - 1}
                                                        onClick={() => handleMoveUnit(idx, 1)}
                                                        className="p-1.5 rounded-lg text-text-dim hover:text-text-main hover:bg-surface disabled:opacity-30 transition-colors cursor-pointer"
                                                        title="Bajar unidad"
                                                    >
                                                        <ArrowDown size={15} />
                                                    </button>
                                                </div>
                                            )}
                                            {!readOnly && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveUnit(idx)}
                                                    className="p-2 rounded-lg text-text-dim hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                                    title="Eliminar esta unidad"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                            {/* DISTRIBUCIÓN HORARIA REGLAMENTARIA (3 COLUMNAS CON STEPPERS DISTINGUIDOS) */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-border-thin divide-y sm:divide-y-0 sm:divide-x divide-border-thin bg-surface text-text-main">
                                {/* Horas contacto con el docente */}
                                <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                                    <span className="font-semibold text-text-dim text-xs sm:text-sm">
                                        Horas contacto con el docente:
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <div className="flex items-stretch bg-bg-deep border border-border-thin rounded-xl overflow-hidden focus-within:border-text-main transition-colors">
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                pattern="[0-9]*[.,]?[0-9]*"
                                                value={u.horasCD}
                                                onFocus={(e) => e.currentTarget.select()}
                                                onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
                                                onKeyDown={(e) => {
                                                    const cur = parseFloat(String(u.horasCD)) || 0;
                                                    if (e.key === 'ArrowUp') {
                                                        e.preventDefault();
                                                        handleUpdateUnit(idx, 'horasCD', Math.round((cur + 1) * 100) / 100);
                                                    } else if (e.key === 'ArrowDown') {
                                                        e.preventDefault();
                                                        handleUpdateUnit(idx, 'horasCD', Math.max(0, Math.round((cur - 1) * 100) / 100));
                                                    }
                                                }}
                                                onChange={(e) => {
                                                    let clean = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                                                    const parts = clean.split('.');
                                                    if (parts.length > 2) {
                                                        clean = parts[0] + '.' + parts.slice(1).join('');
                                                    }
                                                    if (parts.length === 2 && parts[1].length > 2) {
                                                        clean = `${parts[0]}.${parts[1].slice(0, 2)}`;
                                                    }
                                                    handleUpdateUnit(idx, 'horasCD', clean);
                                                }}
                                                onBlur={() => {
                                                    const parsed = Math.round((parseFloat(String(u.horasCD)) || 0) * 100) / 100;
                                                    handleUpdateUnit(idx, 'horasCD', parsed);
                                                }}
                                                disabled={readOnly}
                                                className="w-14 sm:w-16 py-2 px-2 text-center font-bold font-mono text-sm sm:text-base text-text-main bg-transparent outline-none cursor-pointer"
                                            />
                                            {!readOnly && (
                                                <div className="flex flex-col border-l border-border-thin divide-y divide-border-thin bg-surface">
                                                    <button
                                                        type="button"
                                                        tabIndex={-1}
                                                        onClick={() => {
                                                            const cur = parseFloat(String(u.horasCD)) || 0;
                                                            handleUpdateUnit(idx, 'horasCD', Math.round((cur + 1) * 100) / 100);
                                                        }}
                                                        className="px-1.5 py-0.5 hover:bg-bg-deep text-text-dim hover:text-text-main transition-colors cursor-pointer flex items-center justify-center h-1/2"
                                                        title="Aumentar hora"
                                                    >
                                                        <ChevronUp size={13} strokeWidth={2.5} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        tabIndex={-1}
                                                        onClick={() => {
                                                            const cur = parseFloat(String(u.horasCD)) || 0;
                                                            handleUpdateUnit(idx, 'horasCD', Math.max(0, Math.round((cur - 1) * 100) / 100));
                                                        }}
                                                        className="px-1.5 py-0.5 hover:bg-bg-deep text-text-dim hover:text-text-main transition-colors cursor-pointer flex items-center justify-center h-1/2"
                                                        title="Disminuir hora"
                                                    >
                                                        <ChevronDown size={13} strokeWidth={2.5} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Horas Práctico-experimental */}
                                <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                                    <span className="font-semibold text-text-dim text-xs sm:text-sm">
                                        Horas Práctico-experimental:
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <div className="flex items-stretch bg-bg-deep border border-border-thin rounded-xl overflow-hidden focus-within:border-text-main transition-colors">
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                pattern="[0-9]*[.,]?[0-9]*"
                                                value={u.horasAPE}
                                                onFocus={(e) => e.currentTarget.select()}
                                                onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
                                                onKeyDown={(e) => {
                                                    const cur = parseFloat(String(u.horasAPE)) || 0;
                                                    if (e.key === 'ArrowUp') {
                                                        e.preventDefault();
                                                        handleUpdateUnit(idx, 'horasAPE', Math.round((cur + 1) * 100) / 100);
                                                    } else if (e.key === 'ArrowDown') {
                                                        e.preventDefault();
                                                        handleUpdateUnit(idx, 'horasAPE', Math.max(0, Math.round((cur - 1) * 100) / 100));
                                                    }
                                                }}
                                                onChange={(e) => {
                                                    let clean = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                                                    const parts = clean.split('.');
                                                    if (parts.length > 2) {
                                                        clean = parts[0] + '.' + parts.slice(1).join('');
                                                    }
                                                    if (parts.length === 2 && parts[1].length > 2) {
                                                        clean = `${parts[0]}.${parts[1].slice(0, 2)}`;
                                                    }
                                                    handleUpdateUnit(idx, 'horasAPE', clean);
                                                }}
                                                onBlur={() => {
                                                    const parsed = Math.round((parseFloat(String(u.horasAPE)) || 0) * 100) / 100;
                                                    handleUpdateUnit(idx, 'horasAPE', parsed);
                                                }}
                                                disabled={readOnly}
                                                className="w-14 sm:w-16 py-2 px-2 text-center font-bold font-mono text-sm sm:text-base text-text-main bg-transparent outline-none cursor-pointer"
                                            />
                                            {!readOnly && (
                                                <div className="flex flex-col border-l border-border-thin divide-y divide-border-thin bg-surface">
                                                    <button
                                                        type="button"
                                                        tabIndex={-1}
                                                        onClick={() => {
                                                            const cur = parseFloat(String(u.horasAPE)) || 0;
                                                            handleUpdateUnit(idx, 'horasAPE', Math.round((cur + 1) * 100) / 100);
                                                        }}
                                                        className="px-1.5 py-0.5 hover:bg-bg-deep text-text-dim hover:text-text-main transition-colors cursor-pointer flex items-center justify-center h-1/2"
                                                        title="Aumentar hora"
                                                    >
                                                        <ChevronUp size={13} strokeWidth={2.5} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        tabIndex={-1}
                                                        onClick={() => {
                                                            const cur = parseFloat(String(u.horasAPE)) || 0;
                                                            handleUpdateUnit(idx, 'horasAPE', Math.max(0, Math.round((cur - 1) * 100) / 100));
                                                        }}
                                                        className="px-1.5 py-0.5 hover:bg-bg-deep text-text-dim hover:text-text-main transition-colors cursor-pointer flex items-center justify-center h-1/2"
                                                        title="Disminuir hora"
                                                    >
                                                        <ChevronDown size={13} strokeWidth={2.5} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Horas de aprendizaje autónomo */}
                                <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                                    <span className="font-semibold text-text-dim text-xs sm:text-sm">
                                        Horas de aprendizaje autónomo:
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <div className="flex items-stretch bg-bg-deep border border-border-thin rounded-xl overflow-hidden focus-within:border-text-main transition-colors">
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                pattern="[0-9]*[.,]?[0-9]*"
                                                value={u.horasTA}
                                                onFocus={(e) => e.currentTarget.select()}
                                                onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
                                                onKeyDown={(e) => {
                                                    const cur = parseFloat(String(u.horasTA)) || 0;
                                                    if (e.key === 'ArrowUp') {
                                                        e.preventDefault();
                                                        handleUpdateUnit(idx, 'horasTA', Math.round((cur + 1) * 100) / 100);
                                                    } else if (e.key === 'ArrowDown') {
                                                        e.preventDefault();
                                                        handleUpdateUnit(idx, 'horasTA', Math.max(0, Math.round((cur - 1) * 100) / 100));
                                                    }
                                                }}
                                                onChange={(e) => {
                                                    let clean = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                                                    const parts = clean.split('.');
                                                    if (parts.length > 2) {
                                                        clean = parts[0] + '.' + parts.slice(1).join('');
                                                    }
                                                    if (parts.length === 2 && parts[1].length > 2) {
                                                        clean = `${parts[0]}.${parts[1].slice(0, 2)}`;
                                                    }
                                                    handleUpdateUnit(idx, 'horasTA', clean);
                                                }}
                                                onBlur={() => {
                                                    const parsed = Math.round((parseFloat(String(u.horasTA)) || 0) * 100) / 100;
                                                    handleUpdateUnit(idx, 'horasTA', parsed);
                                                }}
                                                disabled={readOnly}
                                                className="w-14 sm:w-16 py-2 px-2 text-center font-bold font-mono text-sm sm:text-base text-text-main bg-transparent outline-none cursor-pointer"
                                            />
                                            {!readOnly && (
                                                <div className="flex flex-col border-l border-border-thin divide-y divide-border-thin bg-surface">
                                                    <button
                                                        type="button"
                                                        tabIndex={-1}
                                                        onClick={() => {
                                                            const cur = parseFloat(String(u.horasTA)) || 0;
                                                            handleUpdateUnit(idx, 'horasTA', Math.round((cur + 1) * 100) / 100);
                                                        }}
                                                        className="px-1.5 py-0.5 hover:bg-bg-deep text-text-dim hover:text-text-main transition-colors cursor-pointer flex items-center justify-center h-1/2"
                                                        title="Aumentar hora"
                                                    >
                                                        <ChevronUp size={13} strokeWidth={2.5} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        tabIndex={-1}
                                                        onClick={() => {
                                                            const cur = parseFloat(String(u.horasTA)) || 0;
                                                            handleUpdateUnit(idx, 'horasTA', Math.max(0, Math.round((cur - 1) * 100) / 100));
                                                        }}
                                                        className="px-1.5 py-0.5 hover:bg-bg-deep text-text-dim hover:text-text-main transition-colors cursor-pointer flex items-center justify-center h-1/2"
                                                        title="Disminuir hora"
                                                    >
                                                        <ChevronDown size={13} strokeWidth={2.5} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* CUERPO DE CONTENIDOS Y TEMAS */}
                            <div className="p-4 sm:p-5 bg-surface">
                                <div className="mb-2.5 flex items-center justify-between">
                                    <span className="text-xs sm:text-[13px] font-bold text-text-dim uppercase tracking-wider">
                                        Contenidos Temáticos y Subtemas:
                                    </span>
                                </div>
                                <CurriculumOutlineEditor
                                    value={u.contenidos}
                                    onChange={(val) => handleUpdateUnit(idx, 'contenidos', val)}
                                    unitNumber={u.num || idx + 1}
                                    disabled={readOnly}
                                />

                                {rdasAsignaturaDisponibles.length > 0 && (
                                    <div className="mt-4 pt-3 border-t border-border-thin space-y-2">
                                        <span className="text-xs font-semibold text-text-dim uppercase tracking-wider block">
                                            Resultados de Aprendizaje (RDA) vinculados a esta unidad:
                                        </span>
                                        <div className="space-y-1.5">
                                            {rdasAsignaturaDisponibles.map((rdaText, rIdx) => {
                                                const checked = (u.rdasRelacionados || []).includes(rdaText);
                                                return (
                                                    <label
                                                        key={rIdx}
                                                        className={`flex items-start gap-2.5 text-xs text-text-main ${
                                                            readOnly ? 'cursor-default opacity-80' : 'cursor-pointer'
                                                        }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            disabled={readOnly}
                                                            checked={checked}
                                                            onChange={() => handleToggleUnitRda(idx, rdaText)}
                                                            className="mt-0.5 rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3]"
                                                        />
                                                        <span className="leading-snug">{rdaText}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))
                )}

                    {!readOnly && (
                        <button
                            type="button"
                            onClick={handleAddUnit}
                            className="w-full py-3 px-4 rounded-xl bg-surface hover:bg-bg-deep border border-dashed border-border-thin hover:border-[#0070f3] flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-text-main transition-all cursor-pointer shadow-2xs"
                        >
                            <Plus size={16} className="text-[#0070f3]" />
                            <span>Añadir Unidad de Estudio</span>
                        </button>
                    )}
                </div>
            </div>

            {/* 2. PANEL INDEPENDIENTE: ASISTENTE DE CÁLCULO Y BALANCE HORARIO */}
            <div className="rounded-xl border border-border-thin overflow-hidden bg-bg-deep shadow-xs">
                {/* Encabezado del panel de balance */}
                <div className="px-4 sm:px-5 py-3 bg-bg-deep border-b border-border-thin">
                    <h5 className="text-xs sm:text-sm font-bold text-text-main tracking-tight">
                        Balance de horas por componente
                    </h5>
                    <p className="text-xs text-text-dim mt-0.5">
                        Verifica que la suma de las unidades coincida con la malla oficial.
                    </p>
                </div>

                {/* 3 Componentes en Grid horizontal con validación individual CD / APE / TA */}
                <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border-thin bg-bg-deep">
                    <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                        <span className="text-xs sm:text-sm font-medium text-text-dim leading-tight">
                            Total horas de contacto docente:
                        </span>
                        <span className={`font-bold font-mono text-sm sm:text-base shrink-0 inline-flex items-center gap-1.5 ${
                            mathSummary.cdMatched ? 'text-text-main' : 'text-amber-600 dark:text-amber-400'
                        }`}>
                            {mathSummary.hasComponentTargets && (
                                <span className={`w-1.5 h-1.5 rounded-full ${mathSummary.cdMatched ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                            )}
                            {mathSummary.sumCD}{mathSummary.hasComponentTargets ? ` / ${objetivoCD}h` : 'h'}
                        </span>
                    </div>

                    <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                        <span className="text-xs sm:text-sm font-medium text-text-dim leading-tight">
                            Total horas de práctico experimental:
                        </span>
                        <span className={`font-bold font-mono text-sm sm:text-base shrink-0 inline-flex items-center gap-1.5 ${
                            mathSummary.apeMatched ? 'text-text-main' : 'text-amber-600 dark:text-amber-400'
                        }`}>
                            {mathSummary.hasComponentTargets && (
                                <span className={`w-1.5 h-1.5 rounded-full ${mathSummary.apeMatched ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                            )}
                            {mathSummary.sumAPE}{mathSummary.hasComponentTargets ? ` / ${objetivoAPE}h` : 'h'}
                        </span>
                    </div>

                    <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                        <span className="text-xs sm:text-sm font-medium text-text-dim leading-tight">
                            Total horas de aprendizaje autónomo:
                        </span>
                        <span className={`font-bold font-mono text-sm sm:text-base shrink-0 inline-flex items-center gap-1.5 ${
                            mathSummary.taMatched ? 'text-text-main' : 'text-amber-600 dark:text-amber-400'
                        }`}>
                            {mathSummary.hasComponentTargets && (
                                <span className={`w-1.5 h-1.5 rounded-full ${mathSummary.taMatched ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                            )}
                            {mathSummary.sumTA}{mathSummary.hasComponentTargets ? ` / ${objetivoTA}h` : 'h'}
                        </span>
                    </div>
                </div>

                {/* Fila Inferior Concisa y Legible */}
                <div className={`px-4 py-3 sm:px-5 sm:py-3.5 border-t border-border-thin bg-bg-deep flex flex-wrap items-center justify-between gap-3 text-sm sm:text-base ${
                    totalHorasOficial > 0
                        ? mathSummary.isMatched
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : mathSummary.diff > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        : 'text-text-main'
                }`}>
                    <div className="flex items-center gap-3">
                        <span className="font-mono font-bold tracking-tight">
                            Total: {mathSummary.grandTotal} / {totalHorasOficial > 0 ? `${totalHorasOficial} hrs` : `${mathSummary.grandTotal} hrs`}
                        </span>
                        {totalHorasOficial > 0 && (
                            <>
                                <span className="opacity-50">·</span>
                                <span className="text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5">
                                    <span className={`w-1.5 h-1.5 rounded-full ${
                                        mathSummary.isMatched
                                            ? 'bg-emerald-500'
                                            : mathSummary.diff > 0
                                            ? 'bg-rose-500'
                                            : 'bg-amber-500'
                                    }`} />
                                    <span>
                                        {mathSummary.isMatched && 'Conforme'}
                                        {!mathSummary.isMatched && mathSummary.diff === 0 && mathSummary.componentsMismatch && 'Desfase interno por componente (CD / APE / TA)'}
                                        {mathSummary.diff > 0 && `Exceso de ${mathSummary.diff} ${mathSummary.diff === 1 ? 'hora' : 'horas'}`}
                                        {mathSummary.diff < 0 && `Faltan ${Math.abs(mathSummary.diff)} ${Math.abs(mathSummary.diff) === 1 ? 'hora' : 'horas'} por asignar`}
                                    </span>
                                </span>
                            </>
                        )}
                    </div>

                    {!readOnly && !mathSummary.isMatched && unidades.length > 0 && (
                        <button
                            type="button"
                            onClick={handleAutoDistributeUnidadesHoras}
                            className="px-3 py-1.5 bg-surface hover:bg-bg-deep border border-border-thin hover:border-[#0070f3] text-text-main text-xs font-semibold rounded-lg transition-colors cursor-pointer shadow-2xs"
                        >
                            Distribuir horas
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
