import React, { useState } from 'react';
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
    tiposAsignatura: TipoAsignaturaOpcionDto[];
    onClose: () => void;
    onSaved: () => Promise<void>;
}

export const EditarMateriaSigafiModal: React.FC<EditarMateriaSigafiModalProps> = ({
    idCarrera,
    idMalla,
    materia,
    tiposAsignatura,
    onClose,
    onSaved
}) => {
    const { addToast } = useNotifications();

    const [codigo, setCodigo] = useState(materia.codigo ?? '');
    const [idTipoAsignatura, setIdTipoAsignatura] = useState<number>(
        materia.id_tipo_asignatura || (tiposAsignatura[0]?.id_tipo_asignatura ?? 1)
    );
    const [horasDocente, setHorasDocente] = useState<string>(String(materia.horas_docente ?? 0));
    const [horasPractico, setHorasPractico] = useState<string>(String(materia.horas_practico_experimental ?? 0));
    const [saving, setSaving] = useState(false);

    const hDoc = Number(horasDocente) || 0;
    const hPrac = Number(horasPractico) || 0;
    const hTotal = materia.horas || 0;
    const hAutonomo = hTotal - hDoc - hPrac;
    const horasExcedidas = hTotal > 0 && hAutonomo < 0;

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
                prerrequisitos_ids: materia.prerrequisitos.map(p => p.id_asignatura)
            });
            addToast(
                'Materia actualizada',
                `Se actualizaron los datos de ${materia.nombre_asignatura}.`,
                'success'
            );
            await onSaved();
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudo actualizar la materia.';
            addToast('Error al guardar', msg, 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="space-y-1 md:col-span-2">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Código
                    </label>
                    <input
                        type="text"
                        maxLength={45}
                        value={codigo}
                        onChange={e => setCodigo(e.target.value)}
                        placeholder="Ej: SOF-201"
                        className="input-vercel !text-xs font-mono"
                    />
                </div>

                <div className="space-y-1 md:col-span-4">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Unidad curricular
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

                <div className="space-y-1 md:col-span-2">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Docencia (CD)
                    </label>
                    <input
                        type="number"
                        min={0}
                        max={hTotal || 1000}
                        value={horasDocente}
                        onChange={e => setHorasDocente(e.target.value)}
                        className="input-vercel !text-xs font-mono"
                    />
                </div>

                <div className="space-y-1 md:col-span-2">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Práctico exp. (APE)
                    </label>
                    <input
                        type="number"
                        min={0}
                        max={hTotal || 1000}
                        step="0.5"
                        value={horasPractico}
                        onChange={e => setHorasPractico(e.target.value)}
                        className="input-vercel !text-xs font-mono"
                    />
                </div>

                <div className="space-y-1 md:col-span-2">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Autónomo (AA)
                    </label>
                    <div
                        className={`w-full rounded-lg border px-3 py-2 text-xs font-mono font-semibold ${
                            horasExcedidas
                                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400'
                                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-text-main'
                        }`}
                    >
                        {hAutonomo} h / {hTotal} h
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                <button
                    type="button"
                    onClick={onClose}
                    disabled={saving}
                    className="btn-vercel-secondary !px-3 !py-1.5"
                >
                    Cancelar
                </button>
                <button
                    type="submit"
                    disabled={saving || horasExcedidas}
                    className="btn-brand !px-3.5 !py-1.5 disabled:opacity-40"
                >
                    {saving ? 'Guardando...' : 'Guardar'}
                </button>
            </div>
        </form>
    );
};
