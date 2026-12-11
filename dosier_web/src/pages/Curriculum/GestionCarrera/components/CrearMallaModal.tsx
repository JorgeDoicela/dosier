import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
    carreraCurricularService,
    type MallaCarreraDto,
    type ModalidadCarreraOpcionDto
} from '../../../../services/carreraCurricularService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';

interface CrearMallaModalProps {
    isOpen: boolean;
    idCarrera: number;
    nombreCarrera: string;
    mallasExistentes: MallaCarreraDto[];
    modalidadesCatalogo?: ModalidadCarreraOpcionDto[];
    onClose: () => void;
    onCreated: (malla: MallaCarreraDto) => Promise<void> | void;
}

export const CrearMallaModal: React.FC<CrearMallaModalProps> = ({
    isOpen,
    idCarrera,
    nombreCarrera,
    mallasExistentes,
    modalidadesCatalogo = [],
    onClose,
    onCreated
}) => {
    const { addToast } = useNotifications();

    const [descripcion, setDescripcion] = useState('');
    const [vigencia, setVigencia] = useState('4');
    const [creditosMinimo, setCreditosMinimo] = useState('');
    const [creditosMaximo, setCreditosMaximo] = useState('');
    const [idModalidad, setIdModalidad] = useState<string>('');
    const [idMallaOrigenClonar, setIdMallaOrigenClonar] = useState<string>('');
    const [activarComoVigente, setActivarComoVigente] = useState<boolean>(true);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const anio = new Date().getFullYear();
        setDescripcion(`MALLA ${anio} ${nombreCarrera}`.slice(0, 100));
        setVigencia('4');
        setCreditosMinimo('');
        setCreditosMaximo('');
        const modActiva = modalidadesCatalogo.find(m => m.activa) ?? modalidadesCatalogo[0];
        setIdModalidad(modActiva ? String(modActiva.id_modalidad) : '');
        setIdMallaOrigenClonar('');
        setActivarComoVigente(true);
    }, [isOpen, nombreCarrera, modalidadesCatalogo]);

    if (!isOpen) return null;

    const handleClose = () => {
        if (submitting) return;
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const descTrim = descripcion.trim();
        if (!descTrim) {
            addToast('Dato requerido', 'Ingrese la descripción de la malla curricular.', 'warning');
            return;
        }

        const vigenciaNum = vigencia.trim() ? Number(vigencia.trim()) : null;
        if (vigenciaNum !== null && (!Number.isInteger(vigenciaNum) || vigenciaNum < 1 || vigenciaNum > 20)) {
            addToast('Dato inválido', 'La vigencia debe ser un entero entre 1 y 20.', 'warning');
            return;
        }

        const minNum = creditosMinimo.trim() ? Number(creditosMinimo.trim()) : null;
        const maxNum = creditosMaximo.trim() ? Number(creditosMaximo.trim()) : null;
        if (minNum !== null && (!Number.isInteger(minNum) || minNum < 0 || minNum > 500)) {
            addToast('Dato inválido', 'Los créditos mínimos deben estar entre 0 y 500.', 'warning');
            return;
        }
        if (maxNum !== null && (!Number.isInteger(maxNum) || maxNum < 0 || maxNum > 500)) {
            addToast('Dato inválido', 'Los créditos máximos deben estar entre 0 y 500.', 'warning');
            return;
        }
        if (minNum !== null && maxNum !== null && minNum > maxNum) {
            addToast('Dato inválido', 'Los créditos mínimos no pueden superar los créditos máximos.', 'warning');
            return;
        }

        const origenId = idMallaOrigenClonar ? Number(idMallaOrigenClonar) : null;
        const modNum = idModalidad.trim() ? Number(idModalidad.trim()) : null;

        setSubmitting(true);
        try {
            const creada = await carreraCurricularService.crearMallaSigafi(idCarrera, {
                descripcion: descTrim,
                vigencia: vigenciaNum,
                creditos_minimo: minNum,
                creditos_maximo: maxNum,
                id_modalidad: modNum && modNum > 0 ? modNum : null,
                activar_como_vigente: activarComoVigente,
                id_malla_origen_clonar: origenId && origenId > 0 ? origenId : null
            });

            addToast(
                'Malla registrada',
                origenId
                    ? `Se creó ${creada.descripcion} clonando ${creada.total_asignaturas} asignaturas.`
                    : `Se registró la malla ${creada.descripcion}.`,
                'success'
            );
            await onCreated(creada);
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error ||
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'No se pudo crear la malla curricular.';
            addToast('Error al crear malla', msg, 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const opcionesClonado = [
        { value: '', label: 'Sin clonar (malla vacía)' },
        ...mallasExistentes.map(m => ({
            value: String(m.id_malla),
            label: `${m.descripcion} (${m.total_asignaturas} asignaturas)`
        }))
    ];

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="crear-malla-modal-title"
        >
            <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                <div className="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                    <div>
                        <h2
                            id="crear-malla-modal-title"
                            className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                        >
                            Nueva malla curricular
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            {nombreCarrera}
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

                <form id="crear-malla-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                    <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-text-main">
                            Descripción de la malla *
                        </label>
                        <input
                            type="text"
                            required
                            maxLength={100}
                            value={descripcion}
                            onChange={e => setDescripcion(e.target.value)}
                            placeholder="Ej: MALLA 2026 REDISEÑO"
                            className="input-vercel !text-xs sm:!text-sm"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Vigencia (niveles)
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={20}
                                value={vigencia}
                                onChange={e => setVigencia(e.target.value)}
                                className="input-vercel !text-xs font-mono"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Créditos mínimo
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={500}
                                value={creditosMinimo}
                                onChange={e => setCreditosMinimo(e.target.value)}
                                placeholder="Opcional"
                                className="input-vercel !text-xs font-mono"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Créditos máximo
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={500}
                                value={creditosMaximo}
                                onChange={e => setCreditosMaximo(e.target.value)}
                                placeholder="Opcional"
                                className="input-vercel !text-xs font-mono"
                            />
                        </div>
                    </div>

                    {modalidadesCatalogo.length > 0 && (
                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Modalidad de la malla
                            </label>
                            <GeistSelect
                                value={idModalidad}
                                onChange={val => setIdModalidad(String(val))}
                                options={modalidadesCatalogo.map(m => ({
                                    value: String(m.id_modalidad),
                                    label: m.activa ? `${m.nombre} (Habilitada)` : m.nombre
                                }))}
                                placeholder="Seleccionar modalidad..."
                            />
                        </div>
                    )}

                    {mallasExistentes.length > 0 && (
                        <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-text-main">
                                Clonar estructura desde una malla previa (opcional)
                            </label>
                            <GeistSelect
                                value={idMallaOrigenClonar}
                                onChange={val => setIdMallaOrigenClonar(String(val))}
                                options={opcionesClonado}
                                placeholder="Sin clonar (malla vacía)"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                Copia todas las asignaturas activas, sus horas y prerrequisitos a la nueva malla.
                            </p>
                        </div>
                    )}

                    <label className="inline-flex items-center gap-2 text-xs text-text-main cursor-pointer select-none pt-1">
                        <input
                            type="checkbox"
                            checked={activarComoVigente}
                            onChange={e => setActivarComoVigente(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer"
                        />
                        <span className="font-medium">Marcar inmediatamente como malla vigente de la carrera</span>
                    </label>
                </form>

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
                        type="submit"
                        form="crear-malla-form"
                        disabled={submitting}
                        className="btn-brand disabled:opacity-40"
                    >
                        {submitting ? 'Creando malla...' : 'Crear malla'}
                    </button>
                </div>
            </div>
        </div>
    );
};
