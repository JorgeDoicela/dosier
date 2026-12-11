import React, { useMemo, useState } from 'react';
import {
    carreraCurricularService,
    type AsignaturaMallaCurricularDto,
    type NivelCarreraOpcionDto,
    type TipoAsignaturaOpcionDto
} from '../../../../services/carreraCurricularService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';

interface EditarMateriaSigafiModalProps {
    idCarrera: number;
    idMalla: number;
    materia: AsignaturaMallaCurricularDto;
    tiposAsignatura: TipoAsignaturaOpcionDto[];
    niveles?: NivelCarreraOpcionDto[];
    materiasMalla?: AsignaturaMallaCurricularDto[];
    canManageStructure?: boolean;
    onClose: () => void;
    onSaved: () => Promise<void>;
}

export const EditarMateriaSigafiModal: React.FC<EditarMateriaSigafiModalProps> = ({
    idCarrera,
    idMalla,
    materia,
    tiposAsignatura,
    niveles = [],
    materiasMalla = [],
    canManageStructure = false,
    onClose,
    onSaved
}) => {
    const { addToast } = useNotifications();

    const [nombreAsignatura, setNombreAsignatura] = useState(materia.nombre_asignatura ?? '');
    const [codigo, setCodigo] = useState(materia.codigo ?? '');
    const [idNivel, setIdNivel] = useState<number>(materia.id_nivel);
    const [idTipoAsignatura, setIdTipoAsignatura] = useState<number>(
        materia.id_tipo_asignatura || (tiposAsignatura[0]?.id_tipo_asignatura ?? 1)
    );
    const [creditos, setCreditos] = useState<string>(String(materia.creditos ?? 0));
    const [horasTotales, setHorasTotales] = useState<string>(String(materia.horas ?? 0));
    const [horasDocente, setHorasDocente] = useState<string>(String(materia.horas_docente ?? 0));
    const [horasPractico, setHorasPractico] = useState<string>(String(materia.horas_practico_experimental ?? 0));
    const [horasAutonomo, setHorasAutonomo] = useState<string>(String(materia.horas_autonomas ?? 0));
    const [prerrequisitosIds, setPrerrequisitosIds] = useState<number[]>(
        () => materia.prerrequisitos.map(p => p.id_asignatura)
    );
    const [saving, setSaving] = useState(false);

    const candidatasPrerrequisito = useMemo(
        () => materiasMalla.filter(m => m.id_asignatura !== materia.id_asignatura),
        [materiasMalla, materia.id_asignatura]
    );

    const hDoc = Number(horasDocente) || 0;
    const hPrac = Number(horasPractico) || 0;
    const hAut = Number(horasAutonomo) || 0;
    const hTotal = canManageStructure ? (Number(horasTotales) || 0) : (materia.horas || 0);
    const sumaHoras = Number((hDoc + hPrac + hAut).toFixed(2));
    const diferenciaHoras = Number((hTotal - sumaHoras).toFixed(2));
    const horasDescuadradas = hTotal > 0 && Math.abs(diferenciaHoras) > 0.01;

    const handleCreditosChange = (value: string) => {
        setCreditos(value);
        const parsed = Number(value);
        if (Number.isInteger(parsed) && parsed > 0 && parsed <= 20) {
            setHorasTotales(String(parsed * 48));
        }
    };

    const togglePrerrequisito = (idAsig: number) => {
        setPrerrequisitosIds(prev =>
            prev.includes(idAsig) ? prev.filter(id => id !== idAsig) : [...prev, idAsig]
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (canManageStructure && !nombreAsignatura.trim()) {
            addToast('Dato requerido', 'El nombre de la asignatura no puede quedar vacío.', 'warning');
            return;
        }
        if (canManageStructure && hTotal <= 0) {
            addToast('Dato inválido', 'El total de horas de la asignatura debe ser mayor a cero.', 'warning');
            return;
        }
        if (horasDescuadradas) {
            const detalle =
                diferenciaHoras > 0
                    ? `faltan ${diferenciaHoras} h para completar las ${hTotal} h`
                    : `excede por ${Math.abs(diferenciaHoras)} h el total de ${hTotal} h`;
            addToast(
                'Horas descuadradas',
                `La suma de CD + APE + AA (${sumaHoras} h) no coincide con el total: ${detalle}.`,
                'warning'
            );
            return;
        }

        const credNum = Number(creditos);

        setSaving(true);
        try {
            await carreraCurricularService.actualizarMateriaMallaSigafi({
                id_carrera: idCarrera,
                id_malla: idMalla,
                id_detalle_malla: materia.id_detalle_malla,
                nombre_asignatura: canManageStructure ? nombreAsignatura.trim() : undefined,
                codigo_asignatura: codigo.trim() ? codigo.trim().toUpperCase() : null,
                id_nivel: canManageStructure && idNivel > 0 ? idNivel : undefined,
                id_tipo_asignatura: idTipoAsignatura,
                creditos: canManageStructure && Number.isFinite(credNum) ? credNum : undefined,
                horas: canManageStructure && hTotal > 0 ? hTotal : undefined,
                horas_docente: Math.max(0, hDoc),
                horas_practico_experimental: Math.max(0, hPrac),
                prerrequisitos_ids: prerrequisitosIds
            });
            addToast(
                'Materia actualizada',
                `Se actualizaron los datos de ${canManageStructure ? nombreAsignatura.trim() : materia.nombre_asignatura}.`,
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
            {canManageStructure && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="space-y-1 md:col-span-5">
                        <label className="block text-[11px] font-medium text-text-dim">
                            Nombre de la asignatura *
                        </label>
                        <input
                            type="text"
                            required
                            maxLength={200}
                            value={nombreAsignatura}
                            onChange={e => setNombreAsignatura(e.target.value)}
                            className="input-vercel !text-xs"
                        />
                    </div>

                    {niveles.length > 0 && (
                        <div className="space-y-1 md:col-span-3">
                            <label className="block text-[11px] font-medium text-text-dim">
                                Semestre / Nivel
                            </label>
                            <GeistSelect
                                value={idNivel}
                                onChange={val => setIdNivel(Number(val))}
                                options={niveles.map(n => ({
                                    value: n.id_nivel,
                                    label: n.nombre
                                }))}
                                placeholder="Seleccionar nivel..."
                            />
                        </div>
                    )}

                    <div className="space-y-1 md:col-span-2">
                        <label className="block text-[11px] font-medium text-text-dim">
                            Créditos
                        </label>
                        <input
                            type="number"
                            min={0}
                            max={50}
                            value={creditos}
                            onChange={e => handleCreditosChange(e.target.value)}
                            className="input-vercel !text-xs font-mono"
                        />
                    </div>

                    <div className="space-y-1 md:col-span-2">
                        <label className="block text-[11px] font-medium text-text-dim">
                            Horas totales
                        </label>
                        <input
                            type="number"
                            min={1}
                            max={1000}
                            value={horasTotales}
                            onChange={e => setHorasTotales(e.target.value)}
                            className="input-vercel !text-xs font-mono"
                        />
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="space-y-1 md:col-span-2">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Código
                    </label>
                    <input
                        type="text"
                        maxLength={30}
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
                        step="0.5"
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
                    <input
                        type="number"
                        min={0}
                        max={hTotal || 1000}
                        step="0.5"
                        value={horasAutonomo}
                        onChange={e => setHorasAutonomo(e.target.value)}
                        className="input-vercel !text-xs font-mono"
                    />
                </div>
            </div>

            {candidatasPrerrequisito.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                    <label className="block text-[11px] font-medium text-text-dim">
                        Prerrequisitos en esta malla
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-32 overflow-y-auto pr-1">
                        {candidatasPrerrequisito.map(item => {
                            const checked = prerrequisitosIds.includes(item.id_asignatura);
                            return (
                                <label
                                    key={item.id_asignatura}
                                    className="inline-flex items-center gap-2 text-xs text-text-main cursor-pointer select-none"
                                >
                                    <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => togglePrerrequisito(item.id_asignatura)}
                                        className="w-3.5 h-3.5 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer shrink-0"
                                    />
                                    <span className="truncate">
                                        {item.nombre_asignatura}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                <div className="inline-flex items-center gap-1.5 text-xs font-mono">
                    <span
                        className={`w-1.5 h-1.5 rounded-full ${
                            horasDescuadradas ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                    />
                    <span
                        className={
                            horasDescuadradas
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : 'text-slate-500 dark:text-zinc-400'
                        }
                    >
                        Total: {sumaHoras} h / {hTotal} h
                        {horasDescuadradas &&
                            (diferenciaHoras > 0
                                ? ` · Faltan ${diferenciaHoras} h`
                                : ` · Excede ${Math.abs(diferenciaHoras)} h`)}
                    </span>
                </div>
                <div className="flex items-center justify-end gap-2">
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
                        disabled={saving || horasDescuadradas}
                        className="btn-brand !px-3.5 !py-1.5 disabled:opacity-40"
                    >
                        {saving ? 'Guardando...' : 'Guardar'}
                    </button>
                </div>
            </div>
        </form>
    );
};
