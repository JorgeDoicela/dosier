import React, { useMemo, useState } from 'react';
import { X, Search } from 'lucide-react';
import {
    carreraCurricularService,
    type AsignaturaMallaCurricularDto,
    type TipoAsignaturaOpcionDto
} from '../../../../services/carreraCurricularService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';

interface EditarMateriaSigafiModalProps {
    idCarrera: number;
    idMalla: number;
    materia: AsignaturaMallaCurricularDto;
    todasLasMaterias: AsignaturaMallaCurricularDto[];
    tiposAsignatura: TipoAsignaturaOpcionDto[];
    onClose: () => void;
    onSaved: () => Promise<void>;
}

export const EditarMateriaSigafiModal: React.FC<EditarMateriaSigafiModalProps> = ({
    idCarrera,
    idMalla,
    materia,
    todasLasMaterias,
    tiposAsignatura,
    onClose,
    onSaved
}) => {
    const { addToast } = useNotifications();

    const [codigo, setCodigo] = useState(materia.codigo ?? '');
    const [idTipoAsignatura, setIdTipoAsignatura] = useState<number>(materia.id_tipo_asignatura || (tiposAsignatura[0]?.id_tipo_asignatura ?? 1));
    const [horasDocente, setHorasDocente] = useState<string>(String(materia.horas_docente ?? 0));
    const [horasPractico, setHorasPractico] = useState<string>(String(materia.horas_practico_experimental ?? 0));
    const [prereqsIds, setPrereqsIds] = useState<number[]>(
        materia.prerrequisitos.map(p => p.id_asignatura)
    );
    const [searchPrereq, setSearchPrereq] = useState('');
    const [saving, setSaving] = useState(false);

    const hDoc = Number(horasDocente) || 0;
    const hPrac = Number(horasPractico) || 0;
    const hTotal = materia.horas || 0;
    const hAutonomo = hTotal - hDoc - hPrac;
    const horasExcedidas = hTotal > 0 && hAutonomo < 0;

    const candidatasPrerrequisitos = useMemo(() => {
        const q = searchPrereq.trim().toLowerCase();
        return todasLasMaterias.filter(m => {
            if (m.id_asignatura === materia.id_asignatura) return false;
            if (!q) return true;
            return (
                m.nombre_asignatura.toLowerCase().includes(q) ||
                (m.codigo || '').toLowerCase().includes(q) ||
                m.semestre.toLowerCase().includes(q)
            );
        });
    }, [todasLasMaterias, materia.id_asignatura, searchPrereq]);

    const togglePrereq = (idAsignatura: number) => {
        setPrereqsIds(prev =>
            prev.includes(idAsignatura)
                ? prev.filter(id => id !== idAsignatura)
                : [...prev, idAsignatura]
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (horasExcedidas) {
            addToast(
                'Horas excedidas',
                `La suma de docencia y práctico experimental (${hDoc + hPrac} h) supera el total de la materia (${hTotal} h).`,
                'warning'
            );
            return;
        }

        setSaving(true);
        try {
            await carreraCurricularService.actualizarMateriaMallaSigafi({
                id_carrera: idCarrera,
                id_malla: idMalla,
                id_detalle_malla: materia.id_detalle_malla,
                codigo_asignatura: codigo.trim() ? codigo.trim().toUpperCase() : null,
                id_tipo_asignatura: idTipoAsignatura,
                horas_docente: Math.max(0, Math.round(hDoc)),
                horas_practico_experimental: Math.max(0, hPrac),
                prerrequisitos_ids: prereqsIds
            });
            addToast(
                'Materia actualizada',
                `Se actualizaron los datos de ${materia.nombre_asignatura} en SIGAFI.`,
                'success'
            );
            await onSaved();
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudo actualizar la materia en SIGAFI.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden">
                <div className="flex items-start justify-between gap-4 px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                    <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {materia.nombre_asignatura}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            {materia.semestre} · {materia.horas} h totales · {materia.creditos} créditos (SIGAFI)
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar"
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                        <X size={16} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
                    <div className="p-6 overflow-y-auto space-y-5 bg-white dark:bg-zinc-950">
                        {/* Código y Unidad Curricular */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                                    Código de la asignatura
                                </label>
                                <input
                                    type="text"
                                    maxLength={45}
                                    value={codigo}
                                    onChange={e => setCodigo(e.target.value)}
                                    placeholder="Ej: SOF-201"
                                    className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                                    Unidad de organización curricular
                                </label>
                                <GeistSelect
                                    value={idTipoAsignatura}
                                    onChange={val => setIdTipoAsignatura(Number(val))}
                                    options={tiposAsignatura.map(t => ({
                                        value: t.id_tipo_asignatura,
                                        label: t.nombre
                                    }))}
                                    placeholder="Seleccionar unidad..."
                                />
                            </div>
                        </div>

                        {/* Horas base de componentes en la malla */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                                    Horas base de la malla (Art. 21 CES)
                                </label>
                                <span
                                    className={`text-xs font-mono font-semibold ${
                                        horasExcedidas
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-slate-500 dark:text-zinc-400'
                                    }`}
                                >
                                    Autónomo resultante: {hAutonomo} h de {hTotal} h
                                </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="space-y-1">
                                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                                        Contacto docente (CD)
                                    </span>
                                    <input
                                        type="number"
                                        min={0}
                                        max={hTotal || 1000}
                                        value={horasDocente}
                                        onChange={e => setHorasDocente(e.target.value)}
                                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                                        Práctico experimental (APE)
                                    </span>
                                    <input
                                        type="number"
                                        min={0}
                                        max={hTotal || 1000}
                                        step="0.5"
                                        value={horasPractico}
                                        onChange={e => setHorasPractico(e.target.value)}
                                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                                        Aprendizaje autónomo (AA)
                                    </span>
                                    <div className="w-full bg-zinc-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-600 dark:text-zinc-300">
                                        {hAutonomo}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Prerrequisitos en la malla */}
                        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                                    Prerrequisitos oficiales ({prereqsIds.length} seleccionados)
                                </label>
                                <div className="relative w-full sm:w-56">
                                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={searchPrereq}
                                        onChange={e => setSearchPrereq(e.target.value)}
                                        placeholder="Filtrar materia..."
                                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                    />
                                </div>
                            </div>

                            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-zinc-800 divide-y divide-slate-100 dark:divide-zinc-800">
                                {candidatasPrerrequisitos.map(cand => {
                                    const checked = prereqsIds.includes(cand.id_asignatura);
                                    return (
                                        <label
                                            key={cand.id_asignatura}
                                            className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs hover:bg-slate-50 dark:hover:bg-zinc-900/60 cursor-pointer"
                                        >
                                            <span className="flex items-center gap-2.5 min-w-0">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => togglePrereq(cand.id_asignatura)}
                                                    className="rounded border-slate-300 text-[#0070f3] focus:ring-[#0070f3]"
                                                />
                                                <span className="truncate text-slate-800 dark:text-zinc-200">
                                                    {cand.nombre_asignatura}
                                                </span>
                                            </span>
                                            <span className="text-[11px] font-mono text-slate-400 shrink-0">
                                                {cand.semestre}
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 cursor-pointer"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving || horasExcedidas}
                            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] disabled:opacity-40 cursor-pointer"
                        >
                            {saving ? 'Guardando...' : 'Guardar en SIGAFI'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
