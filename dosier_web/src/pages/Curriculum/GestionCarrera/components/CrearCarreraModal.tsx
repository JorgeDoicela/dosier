import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
    carreraCurricularService,
    type CarreraGestionableDto,
    type ModalidadCarreraOpcionDto
} from '../../../../services/carreraCurricularService';
import { useNotifications } from '../../../../api/NotificationsContext';

interface CrearCarreraModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCreated: (carrera: CarreraGestionableDto) => Promise<void> | void;
}

const NOMBRES_NIVELES = [
    'Primero',
    'Segundo',
    'Tercero',
    'Cuarto',
    'Quinto',
    'Sexto',
    'Séptimo',
    'Octavo',
    'Noveno',
    'Décimo'
];

export const CrearCarreraModal: React.FC<CrearCarreraModalProps> = ({
    isOpen,
    onClose,
    onCreated
}) => {
    const { addToast } = useNotifications();

    const [catalogoModalidades, setCatalogoModalidades] = useState<ModalidadCarreraOpcionDto[]>([]);
    const [loadingModalidades, setLoadingModalidades] = useState(false);

    const [nombreCarrera, setNombreCarrera] = useState('');
    const [aliasCarrera, setAliasCarrera] = useState('');
    const [codigoCases, setCodigoCases] = useState('');
    const [numeroCreditos, setNumeroCreditos] = useState('');
    const [directorCarrera, setDirectorCarrera] = useState('');
    const [modalidadesIds, setModalidadesIds] = useState<number[]>([]);
    const [numeroNiveles, setNumeroNiveles] = useState<number>(4);
    const [crearMallaInicial, setCrearMallaInicial] = useState<boolean>(true);
    const [descripcionMalla, setDescripcionMalla] = useState('');
    const [vigenciaMalla, setVigenciaMalla] = useState('4');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;

        let mounted = true;
        setLoadingModalidades(true);
        carreraCurricularService
            .getCatalogoModalidades()
            .then(mods => {
                if (!mounted) return;
                setCatalogoModalidades(mods);
                if (mods.length > 0) {
                    setModalidadesIds([mods[0].id_modalidad]);
                }
            })
            .catch(() => {
                if (!mounted) return;
                addToast('Error de catálogo', 'No se pudo cargar el catálogo de modalidades.', 'error');
            })
            .finally(() => {
                if (mounted) setLoadingModalidades(false);
            });

        return () => {
            mounted = false;
        };
    }, [isOpen, addToast]);

    const resetForm = () => {
        setNombreCarrera('');
        setAliasCarrera('');
        setCodigoCases('');
        setNumeroCreditos('');
        setDirectorCarrera('');
        setNumeroNiveles(4);
        setCrearMallaInicial(true);
        setDescripcionMalla('');
        setVigenciaMalla('4');
        if (catalogoModalidades.length > 0) {
            setModalidadesIds([catalogoModalidades[0].id_modalidad]);
        } else {
            setModalidadesIds([]);
        }
    };

    const placeholderMalla = useMemo(() => {
        const anio = new Date().getFullYear();
        const nombre = nombreCarrera.trim().toUpperCase() || 'CARRERA';
        return `MALLA ${anio} ${nombre}`.slice(0, 100);
    }, [nombreCarrera]);

    const previewNiveles = useMemo(
        () => NOMBRES_NIVELES.slice(0, numeroNiveles).join(' · '),
        [numeroNiveles]
    );

    if (!isOpen) return null;

    const toggleModalidad = (idModalidad: number) => {
        setModalidadesIds(prev =>
            prev.includes(idModalidad)
                ? prev.filter(id => id !== idModalidad)
                : [...prev, idModalidad]
        );
    };

    const handleClose = () => {
        if (submitting) return;
        resetForm();
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const nombreTrim = nombreCarrera.trim();
        const aliasTrim = aliasCarrera.trim().toUpperCase();

        if (!nombreTrim) {
            addToast('Dato requerido', 'Ingrese el nombre oficial de la carrera.', 'warning');
            return;
        }
        if (!aliasTrim || aliasTrim.length > 5) {
            addToast('Dato inválido', 'La sigla o alias es obligatoria y admite hasta 5 caracteres.', 'warning');
            return;
        }
        if (catalogoModalidades.length > 0 && modalidadesIds.length === 0) {
            addToast('Modalidad requerida', 'Seleccione al menos una modalidad habilitada.', 'warning');
            return;
        }

        const creditosNum = numeroCreditos.trim() ? Number(numeroCreditos.trim()) : null;
        if (creditosNum !== null && (!Number.isInteger(creditosNum) || creditosNum < 0 || creditosNum > 500)) {
            addToast('Dato inválido', 'El total de créditos debe ser un número entero entre 0 y 500.', 'warning');
            return;
        }

        const vigenciaNum = vigenciaMalla.trim() ? Number(vigenciaMalla.trim()) : null;
        if (
            crearMallaInicial &&
            vigenciaNum !== null &&
            (!Number.isInteger(vigenciaNum) || vigenciaNum < 1 || vigenciaNum > 20)
        ) {
            addToast('Dato inválido', 'La vigencia de la malla debe ser un entero entre 1 y 20.', 'warning');
            return;
        }

        setSubmitting(true);
        try {
            const creada = await carreraCurricularService.crearCarreraSigafi({
                nombre_carrera: nombreTrim,
                alias_carrera: aliasTrim,
                codigo_cases: codigoCases.trim() ? codigoCases.trim().toUpperCase() : null,
                numero_creditos: creditosNum,
                director_carrera: directorCarrera.trim() || null,
                modalidades_ids: modalidadesIds,
                numero_niveles: numeroNiveles,
                crear_malla_inicial: crearMallaInicial,
                descripcion_malla_inicial: descripcionMalla.trim() || null,
                vigencia_malla_inicial: crearMallaInicial ? vigenciaNum : null
            });

            addToast(
                'Carrera registrada',
                `Se registró ${creada.nombre_carrera} con sus niveles académicos en SIGAFI.`,
                'success'
            );
            resetForm();
            await onCreated(creada);
            onClose();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error ||
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
                'No se pudo crear la carrera.';
            addToast('Error al crear carrera', msg, 'error');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
            aria-labelledby="crear-carrera-modal-title"
        >
            <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                {/* Cabecera sólida */}
                <div className="flex items-center justify-between px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 shrink-0">
                    <div>
                        <h2
                            id="crear-carrera-modal-title"
                            className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                        >
                            Nueva carrera institucional
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            Registra la carrera en SIGAFI junto con sus modalidades, niveles académicos y malla inicial.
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

                {/* Cuerpo del formulario */}
                <form id="crear-carrera-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                    {/* Bloque 1: Identificación */}
                    <section className="space-y-4">
                        <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Identificación de la carrera
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                            <div className="sm:col-span-4 space-y-1.5">
                                <label className="block text-xs font-medium text-text-main">
                                    Nombre oficial de la carrera *
                                </label>
                                <input
                                    type="text"
                                    required
                                    maxLength={100}
                                    value={nombreCarrera}
                                    onChange={e => setNombreCarrera(e.target.value)}
                                    placeholder="Ej: Ciberseguridad"
                                    className="input-vercel !text-xs sm:!text-sm"
                                />
                            </div>
                            <div className="sm:col-span-2 space-y-1.5">
                                <label className="block text-xs font-medium text-text-main">
                                    Sigla / Alias *
                                </label>
                                <input
                                    type="text"
                                    required
                                    maxLength={5}
                                    value={aliasCarrera}
                                    onChange={e => setAliasCarrera(e.target.value.toUpperCase())}
                                    placeholder="Ej: CIB"
                                    className="input-vercel !text-xs font-mono uppercase"
                                />
                            </div>
                            <div className="sm:col-span-3 space-y-1.5">
                                <label className="block text-xs font-medium text-text-main">
                                    Código CACES / CES
                                </label>
                                <input
                                    type="text"
                                    maxLength={20}
                                    value={codigoCases}
                                    onChange={e => setCodigoCases(e.target.value.toUpperCase())}
                                    placeholder="Ej: 550619A-P-01"
                                    className="input-vercel !text-xs font-mono"
                                />
                            </div>
                            <div className="sm:col-span-3 space-y-1.5">
                                <label className="block text-xs font-medium text-text-main">
                                    Total de créditos
                                </label>
                                <input
                                    type="number"
                                    min={0}
                                    max={500}
                                    value={numeroCreditos}
                                    onChange={e => setNumeroCreditos(e.target.value)}
                                    placeholder="Ej: 60"
                                    className="input-vercel !text-xs font-mono"
                                />
                            </div>
                            <div className="sm:col-span-6 space-y-1.5">
                                <label className="block text-xs font-medium text-text-main">
                                    Director / Coordinador inicial (opcional)
                                </label>
                                <input
                                    type="text"
                                    maxLength={100}
                                    value={directorCarrera}
                                    onChange={e => setDirectorCarrera(e.target.value)}
                                    placeholder="Nombre completo del responsable"
                                    className="input-vercel !text-xs sm:!text-sm"
                                />
                            </div>
                        </div>
                    </section>

                    {/* Bloque 2: Modalidades y niveles */}
                    <section className="space-y-4 pt-5 border-t border-slate-200 dark:border-zinc-800">
                        <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Modalidades y estructura de niveles
                        </h3>

                        <div className="space-y-2">
                            <label className="block text-xs font-medium text-text-main">
                                Modalidades habilitadas *
                            </label>
                            {loadingModalidades ? (
                                <div className="h-6 w-48 rounded bg-slate-100 dark:bg-zinc-900 animate-pulse" />
                            ) : (
                                <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
                                    {catalogoModalidades.map(mod => {
                                        const selected = modalidadesIds.includes(mod.id_modalidad);
                                        return (
                                            <label
                                                key={mod.id_modalidad}
                                                className="inline-flex items-center gap-2 text-xs text-text-main cursor-pointer select-none"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={selected}
                                                    onChange={() => toggleModalidad(mod.id_modalidad)}
                                                    className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer"
                                                />
                                                <span className={selected ? 'font-medium' : 'text-text-muted'}>
                                                    {mod.nombre}
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="space-y-2">
                            <label className="block text-xs font-medium text-text-main">
                                Duración en niveles académicos (semestres) *
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                                {[4, 5, 6].map(n => {
                                    const active = numeroNiveles === n;
                                    return (
                                        <button
                                            key={n}
                                            type="button"
                                            onClick={() => {
                                                setNumeroNiveles(n);
                                                setVigenciaMalla(String(n));
                                            }}
                                            className={`px-3.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                                                active
                                                    ? 'border-[#0070f3] bg-[#0070f3] text-white font-semibold'
                                                    : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-text-main hover:bg-slate-50 dark:hover:bg-zinc-900 font-medium'
                                            }`}
                                        >
                                            {n} niveles
                                        </button>
                                    );
                                })}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                Niveles generados en SIGAFI: {previewNiveles}
                            </p>
                        </div>
                    </section>

                    {/* Bloque 3: Malla inicial */}
                    <section className="space-y-4 pt-5 border-t border-slate-200 dark:border-zinc-800">
                        <div className="flex items-center justify-between gap-3">
                            <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Malla curricular inicial
                            </h3>
                            <label className="inline-flex items-center gap-2 text-xs text-text-main cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={crearMallaInicial}
                                    onChange={e => setCrearMallaInicial(e.target.checked)}
                                    className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] cursor-pointer"
                                />
                                <span className="font-medium">Crear malla vigente automáticamente</span>
                            </label>
                        </div>

                        {crearMallaInicial && (
                            <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                                <div className="sm:col-span-4 space-y-1.5">
                                    <label className="block text-xs font-medium text-text-main">
                                        Descripción de la malla
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={100}
                                        value={descripcionMalla}
                                        onChange={e => setDescripcionMalla(e.target.value)}
                                        placeholder={placeholderMalla}
                                        className="input-vercel !text-xs sm:!text-sm"
                                    />
                                </div>
                                <div className="sm:col-span-2 space-y-1.5">
                                    <label className="block text-xs font-medium text-text-main">
                                        Vigencia (niveles)
                                    </label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={20}
                                        value={vigenciaMalla}
                                        onChange={e => setVigenciaMalla(e.target.value)}
                                        className="input-vercel !text-xs font-mono"
                                    />
                                </div>
                            </div>
                        )}
                    </section>
                </form>

                {/* Pie sólido */}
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
                        form="crear-carrera-form"
                        disabled={submitting}
                        className="btn-brand disabled:opacity-40"
                    >
                        {submitting ? 'Creando carrera...' : 'Crear carrera'}
                    </button>
                </div>
            </div>
        </div>
    );
};
