import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
    carreraCurricularService,
    type AsignaturaCatalogoItemDto,
    type AsignaturaMallaCurricularDto,
    type NivelCarreraOpcionDto,
    type TipoAsignaturaOpcionDto
} from '../../../../services/carreraCurricularService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';

interface AgregarMateriaMallaModalProps {
    isOpen: boolean;
    idCarrera: number;
    idMalla: number;
    nombreCarrera: string;
    descripcionMalla: string;
    materiasExistentesEnMalla: AsignaturaMallaCurricularDto[];
    onClose: () => void;
    onAdded: () => Promise<void> | void;
}

export const AgregarMateriaMallaModal: React.FC<AgregarMateriaMallaModalProps> = ({
    isOpen,
    idCarrera,
    idMalla,
    nombreCarrera,
    descripcionMalla,
    materiasExistentesEnMalla,
    onClose,
    onAdded
}) => {
    const { addToast } = useNotifications();

    const [loadingCatalogos, setLoadingCatalogos] = useState(false);
    const [niveles, setNiveles] = useState<NivelCarreraOpcionDto[]>([]);
    const [tiposAsignatura, setTiposAsignatura] = useState<TipoAsignaturaOpcionDto[]>([]);
    const [catalogoAsignaturas, setCatalogoAsignaturas] = useState<AsignaturaCatalogoItemDto[]>([]);

    const [modo, setModo] = useState<'nueva' | 'existente'>('nueva');
    const [idAsignaturaExistente, setIdAsignaturaExistente] = useState<string>('');
    const [nombreAsignatura, setNombreAsignatura] = useState('');
    const [codigoAsignatura, setCodigoAsignatura] = useState('');
    const [idNivel, setIdNivel] = useState<string>('');
    const [idTipoAsignatura, setIdTipoAsignatura] = useState<string>('');
    const [creditos, setCreditos] = useState('3');
    const [horas, setHoras] = useState('144');
    const [horasDocente, setHorasDocente] = useState('48');
    const [horasPractico, setHorasPractico] = useState('32');
    const [horasAutonomo, setHorasAutonomo] = useState('64');
    const [prerrequisitosIds, setPrerrequisitosIds] = useState<number[]>([]);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;

        let mounted = true;
        setLoadingCatalogos(true);
        carreraCurricularService
            .getCatalogosMalla(idCarrera)
            .then(cat => {
                if (!mounted) return;
                setNiveles(cat.niveles);
                setTiposAsignatura(cat.tipos_asignatura);
                setCatalogoAsignaturas(cat.asignaturas_catalogo);
                setIdNivel(cat.niveles[0] ? String(cat.niveles[0].id_nivel) : '');
                setIdTipoAsignatura(cat.tipos_asignatura[0] ? String(cat.tipos_asignatura[0].id_tipo_asignatura) : '');
            })
            .catch(() => {
                if (!mounted) return;
                addToast('Error de catálogo', 'No se pudieron cargar los niveles y catálogos de la malla.', 'error');
            })
            .finally(() => {
                if (mounted) setLoadingCatalogos(false);
            });

        setModo('nueva');
        setIdAsignaturaExistente('');
        setNombreAsignatura('');
        setCodigoAsignatura('');
        setCreditos('3');
        setHoras('144');
        setHorasDocente('48');
        setHorasPractico('32');
        setHorasAutonomo('64');
        setPrerrequisitosIds([]);

        return () => {
            mounted = false;
        };
    }, [isOpen, idCarrera, addToast]);

    const idsEnMalla = useMemo(
        () => new Set(materiasExistentesEnMalla.map(m => m.id_asignatura)),
        [materiasExistentesEnMalla]
    );

    const asignaturasDisponiblesCatalogo = useMemo(
        () => catalogoAsignaturas.filter(a => !idsEnMalla.has(a.id_asignatura)),
        [catalogoAsignaturas, idsEnMalla]
    );

    const horasNum = Number(horas) || 0;
    const hDocNum = Number(horasDocente) || 0;
    const hPractNum = Number(horasPractico) || 0;
    const hAutNum = Number(horasAutonomo) || 0;
    const sumaHoras = Number((hDocNum + hPractNum + hAutNum).toFixed(2));
    const diferenciaHoras = Number((horasNum - sumaHoras).toFixed(2));
    const horasDescuadradas = horasNum > 0 && Math.abs(diferenciaHoras) > 0.01;

    if (!isOpen) return null;

    const handleClose = () => {
        if (submitting) return;
        onClose();
    };

    const handleCreditosChange = (value: string) => {
        setCreditos(value);
        const parsed = Number(value);
        if (Number.isInteger(parsed) && parsed > 0 && parsed <= 20) {
            setHoras(String(parsed * 48));
        }
    };

    const togglePrerrequisito = (idAsig: number) => {
        setPrerrequisitosIds(prev =>
            prev.includes(idAsig) ? prev.filter(id => id !== idAsig) : [...prev, idAsig]
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const nivelNum = Number(idNivel);
        const tipoNum = Number(idTipoAsignatura);
        const credNum = Number(creditos);

        if (!nivelNum || nivelNum <= 0) {
            addToast('Dato requerido', 'Seleccione el nivel o semestre de la asignatura.', 'warning');
            return;
        }
        if (!tipoNum || tipoNum <= 0) {
            addToast('Dato requerido', 'Seleccione la unidad de organización curricular.', 'warning');
            return;
        }
        if (modo === 'existente' && (!idAsignaturaExistente || Number(idAsignaturaExistente) <= 0)) {
            addToast('Dato requerido', 'Seleccione una asignatura del catálogo SIGAFI.', 'warning');
            return;
        }
        if (modo === 'nueva' && !nombreAsignatura.trim()) {
            addToast('Dato requerido', 'Ingrese el nombre de la asignatura.', 'warning');
            return;
        }
        if (horasNum <= 0) {
            addToast('Dato inválido', 'El total de horas debe ser mayor a cero.', 'warning');
            return;
        }
        if (horasDescuadradas) {
            addToast(
                'Desfase horario RRA',
                `La suma de CD + APE + AA (${sumaHoras} h) debe ser exactamente igual al total de horas (${horasNum} h).`,
                'warning'
            );
            return;
        }

        setSubmitting(true);
        try {
            const creada = await carreraCurricularService.agregarMateriaMallaSigafi(idCarrera, idMalla, {
                id_asignatura_existente: modo === 'existente' ? Number(idAsignaturaExistente) : null,
                nombre_asignatura: modo === 'nueva' ? nombreAsignatura.trim() : null,
                codigo_asignatura: codigoAsignatura.trim() ? codigoAsignatura.trim().toUpperCase() : null,
                id_nivel: nivelNum,
                id_tipo_asignatura: tipoNum,
                creditos: Number.isFinite(credNum) ? credNum : 0,
                horas: horasNum,
                horas_docente: hDocNum,
                horas_practico_experimental: hPractNum,
                prerrequisitos_ids: prerrequisitosIds
            });

            addToast(
                'Asignatura agregada',
                `${creada.nombre_asignatura} se incorporó a ${descripcionMalla}.`,
                'success'
            );
            await onAdded();
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error ||
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'No se pudo agregar la asignatura a la malla.';
            addToast('Error al agregar asignatura', msg, 'error');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agregar-materia-modal-title"
        >
            <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                <div className="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                    <div>
                        <h2
                            id="agregar-materia-modal-title"
                            className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                        >
                            Agregar asignatura a la malla
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            {nombreCarrera} · {descripcionMalla}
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

                <form id="agregar-materia-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                    {/* Selector de modo en riel plano */}
                    <div className="border-b border-slate-200 dark:border-zinc-800">
                        <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar">
                            {(
                                [
                                    { key: 'nueva', label: 'Registrar nueva asignatura' },
                                    { key: 'existente', label: 'Seleccionar del catálogo SIGAFI' }
                                ] as const
                            ).map(tab => {
                                const active = modo === tab.key;
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setModo(tab.key)}
                                        className={`pb-2.5 pt-1 text-xs border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                                            active
                                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </nav>
                    </div>

                    {loadingCatalogos ? (
                        <div className="h-32 rounded-lg bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                    ) : (
                        <>
                            {/* Identificación de asignatura */}
                            <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                                {modo === 'nueva' ? (
                                    <div className="sm:col-span-4 space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Nombre de la asignatura *
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            maxLength={200}
                                            value={nombreAsignatura}
                                            onChange={e => setNombreAsignatura(e.target.value)}
                                            placeholder="Ej: Arquitectura de Software"
                                            className="input-vercel !text-xs sm:!text-sm"
                                        />
                                    </div>
                                ) : (
                                    <div className="sm:col-span-4 space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Asignatura del catálogo SIGAFI *
                                        </label>
                                        <GeistSelect
                                            value={idAsignaturaExistente}
                                            onChange={val => {
                                                const idStr = String(val);
                                                setIdAsignaturaExistente(idStr);
                                                const found = asignaturasDisponiblesCatalogo.find(
                                                    a => String(a.id_asignatura) === idStr
                                                );
                                                if (found?.codigo) setCodigoAsignatura(found.codigo);
                                            }}
                                            options={asignaturasDisponiblesCatalogo.map(a => ({
                                                value: String(a.id_asignatura),
                                                label: a.codigo
                                                    ? `${a.nombre_asignatura} (${a.codigo})`
                                                    : a.nombre_asignatura
                                            }))}
                                            placeholder="Buscar y seleccionar asignatura..."
                                        />
                                    </div>
                                )}

                                <div className="sm:col-span-2 space-y-1.5">
                                    <label className="block text-xs font-medium text-text-main">
                                        Código
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={30}
                                        value={codigoAsignatura}
                                        onChange={e => setCodigoAsignatura(e.target.value.toUpperCase())}
                                        placeholder="Ej: SOF-301"
                                        className="input-vercel !text-xs font-mono uppercase"
                                    />
                                </div>

                                <div className="sm:col-span-3 space-y-1.5">
                                    <label className="block text-xs font-medium text-text-main">
                                        Nivel / Semestre *
                                    </label>
                                    <GeistSelect
                                        value={idNivel}
                                        onChange={val => setIdNivel(String(val))}
                                        options={niveles.map(n => ({
                                            value: String(n.id_nivel),
                                            label: n.nombre
                                        }))}
                                        placeholder="Seleccionar nivel..."
                                    />
                                </div>

                                <div className="sm:col-span-3 space-y-1.5">
                                    <label className="block text-xs font-medium text-text-main">
                                        Unidad de organización curricular *
                                    </label>
                                    <GeistSelect
                                        value={idTipoAsignatura}
                                        onChange={val => setIdTipoAsignatura(String(val))}
                                        options={tiposAsignatura.map(t => ({
                                            value: String(t.id_tipo_asignatura),
                                            label: t.nombre
                                        }))}
                                        placeholder="Seleccionar unidad..."
                                    />
                                </div>
                            </div>

                            {/* Carga horaria y créditos (RRA Art. 21) */}
                            <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                        Créditos y distribución horaria (1 crédito = 48 h)
                                    </h3>
                                    <span
                                        className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${
                                            horasDescuadradas
                                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                                : 'text-slate-500 dark:text-zinc-400'
                                        }`}
                                    >
                                        <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                                horasDescuadradas ? 'bg-rose-500' : 'bg-emerald-500'
                                            }`}
                                        />
                                        <span>
                                            Suma: {sumaHoras} h / {horasNum} h
                                            {horasDescuadradas &&
                                                (diferenciaHoras > 0
                                                    ? ` (faltan ${diferenciaHoras} h)`
                                                    : ` (excede ${Math.abs(diferenciaHoras)} h)`)}
                                        </span>
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Créditos *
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
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Horas totales *
                                        </label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={1000}
                                            value={horas}
                                            onChange={e => setHoras(e.target.value)}
                                            className="input-vercel !text-xs font-mono"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Docencia (CD)
                                        </label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={1000}
                                            step="0.5"
                                            value={horasDocente}
                                            onChange={e => setHorasDocente(e.target.value)}
                                            className="input-vercel !text-xs font-mono"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Práctico exp. (APE)
                                        </label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={1000}
                                            step="0.5"
                                            value={horasPractico}
                                            onChange={e => setHorasPractico(e.target.value)}
                                            className="input-vercel !text-xs font-mono"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="block text-xs font-medium text-text-main">
                                            Autónomo (AA)
                                        </label>
                                        <input
                                            type="number"
                                            min={0}
                                            max={1000}
                                            step="0.5"
                                            value={horasAutonomo}
                                            onChange={e => setHorasAutonomo(e.target.value)}
                                            className="input-vercel !text-xs font-mono"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Prerrequisitos opcionales */}
                            {materiasExistentesEnMalla.length > 0 && (
                                <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-2">
                                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                        Prerrequisitos en esta malla (opcional)
                                    </h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                                        {materiasExistentesEnMalla.map(m => {
                                            const checked = prerrequisitosIds.includes(m.id_asignatura);
                                            return (
                                                <label
                                                    key={m.id_asignatura}
                                                    className="inline-flex items-center gap-2 text-xs text-text-main cursor-pointer select-none"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => togglePrerrequisito(m.id_asignatura)}
                                                        className="w-3.5 h-3.5 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer shrink-0"
                                                    />
                                                    <span className="truncate">
                                                        {m.nombre_asignatura}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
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
                        form="agregar-materia-form"
                        disabled={submitting || loadingCatalogos || horasDescuadradas}
                        className="btn-brand disabled:opacity-40"
                    >
                        {submitting ? 'Agregando...' : 'Agregar asignatura'}
                    </button>
                </div>
            </div>
        </div>
    );
};
