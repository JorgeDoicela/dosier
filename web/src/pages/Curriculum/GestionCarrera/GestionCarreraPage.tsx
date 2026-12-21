import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    carreraCurricularService,
    type CarreraGestionableDto,
    type GobernanzaCarreraResumenDto
} from '../../../services/carreraCurricularService';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { PageHeader } from '../../../components/Common/PageHeader';
import { PageContainer } from '../../../components/Common/PageContainer';
import { useNotifications } from '../../../api/NotificationsContext';
import { useAuth } from '../../../api/AuthContext';
import { PerfilYRdasTab } from './components/PerfilYRdasTab';
import { MateriasYRdasTab } from './components/MateriasYRdasTab';
import { ProyectoCesTab } from './components/ProyectoCesTab';
import { CrearCarreraModal } from './components/CrearCarreraModal';
import { CrearMallaModal } from './components/CrearMallaModal';
import { EditarMallaModal } from './components/EditarMallaModal';
import { AutoridadesPeriodoTab } from './components/AutoridadesPeriodoTab';

type TabKey = 'resultados' | 'materias' | 'resolucion' | 'autoridades';

export const GestionCarreraPage: React.FC = () => {
    const { addToast } = useNotifications();
    const { isAdmin, isVicerrector, isCoordAcad } = useAuth();
    const canManageStructure = isAdmin || isVicerrector;
    const canManageAuthorities = isAdmin || isVicerrector || isCoordAcad;
    const [searchParams, setSearchParams] = useSearchParams();

    const [carreras, setCarreras] = useState<CarreraGestionableDto[]>([]);
    const [selectedCarreraId, setSelectedCarreraId] = useState<number | null>(null);
    const [selectedMallaId, setSelectedMallaId] = useState<number | null>(null);
    const [resumen, setResumen] = useState<GobernanzaCarreraResumenDto | null>(null);

    const [loadingCarreras, setLoadingCarreras] = useState(true);
    const [loadingResumen, setLoadingResumen] = useState(false);
    const initialTabParam = searchParams.get('tab');
    const [activeTab, setActiveTab] = useState<TabKey>(
        initialTabParam === 'autoridades' && canManageAuthorities ? 'autoridades' : 'resultados'
    );
    const [isCrearCarreraOpen, setIsCrearCarreraOpen] = useState(false);
    const [isCrearMallaOpen, setIsCrearMallaOpen] = useState(false);
    const [isEditarMallaOpen, setIsEditarMallaOpen] = useState(false);
    const [confirmActivarMallaOpen, setConfirmActivarMallaOpen] = useState(false);
    const [activandoMalla, setActivandoMalla] = useState(false);

    useEffect(() => {
        if (searchParams.get('tab') === 'autoridades' && canManageAuthorities) {
            setActiveTab('autoridades');
        }
    }, [searchParams, canManageAuthorities]);

    const handleSelectTab = (tab: TabKey) => {
        setActiveTab(tab);
        const nextParams = new URLSearchParams(searchParams);
        if (tab === 'autoridades') {
            nextParams.set('tab', 'autoridades');
        } else {
            nextParams.delete('tab');
        }
        setSearchParams(nextParams, { replace: true });
    };

    const fetchCarreras = useCallback(
        async (preferredCarreraId?: number, preferredMallaId?: number | null) => {
            setLoadingCarreras(true);
            try {
                const list = await carreraCurricularService.getMisCarrerasGestionables(canManageStructure);
                setCarreras(list);

                if (list.length === 0) {
                    setSelectedCarreraId(null);
                    setSelectedMallaId(null);
                    return;
                }

                const targetCarrera =
                    (preferredCarreraId ? list.find(c => c.id_carrera === preferredCarreraId) : null) ??
                    list[0];

                setSelectedCarreraId(targetCarrera.id_carrera);

                if (preferredMallaId !== undefined) {
                    const exists = targetCarrera.mallas.some(m => m.id_malla === preferredMallaId);
                    if (exists) {
                        setSelectedMallaId(preferredMallaId);
                        return;
                    }
                }

                const mallaActiva = targetCarrera.mallas.find(m => m.activa) || targetCarrera.mallas[0];
                setSelectedMallaId(mallaActiva ? mallaActiva.id_malla : null);
            } catch {
                addToast('Error de carga', 'No se pudieron cargar las carreras asignadas.', 'error');
            } finally {
                setLoadingCarreras(false);
            }
        },
        [canManageStructure, addToast]
    );

    useEffect(() => {
        fetchCarreras();
    }, [fetchCarreras]);

    const carreraActiva = useMemo(
        () => carreras.find(c => c.id_carrera === selectedCarreraId) ?? null,
        [carreras, selectedCarreraId]
    );

    const mallaSeleccionada = useMemo(
        () => carreraActiva?.mallas.find(m => m.id_malla === selectedMallaId) ?? null,
        [carreraActiva, selectedMallaId]
    );

    const handleConfirmarActivarMalla = async () => {
        if (!carreraActiva || !mallaSeleccionada) return;
        setActivandoMalla(true);
        try {
            await carreraCurricularService.activarMallaSigafi(
                carreraActiva.id_carrera,
                mallaSeleccionada.id_malla
            );
            addToast(
                'Malla vigente actualizada',
                `${mallaSeleccionada.descripcion} es ahora la malla vigente de ${carreraActiva.nombre_carrera}.`,
                'success'
            );
            setConfirmActivarMallaOpen(false);
            await fetchCarreras(carreraActiva.id_carrera, mallaSeleccionada.id_malla);
            await fetchResumen();
        } catch (err: unknown) {
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                'No se pudo actualizar la vigencia de la malla.';
            addToast('Error al activar malla', msg, 'error');
        } finally {
            setActivandoMalla(false);
        }
    };

    const fetchResumen = useCallback(async () => {
        if (!selectedCarreraId) {
            setResumen(null);
            return;
        }
        setLoadingResumen(true);
        try {
            const data = await carreraCurricularService.getResumenCarrera(
                selectedCarreraId,
                selectedMallaId ?? undefined
            );
            setResumen(data);
        } catch {
            setResumen(null);
            addToast('Error de carga', 'No se pudo cargar la configuración curricular de la carrera.', 'error');
        } finally {
            setLoadingResumen(false);
        }
    }, [selectedCarreraId, selectedMallaId, addToast]);

    useEffect(() => {
        fetchResumen();
    }, [fetchResumen]);

    const handleChangeCarrera = (nextId: number) => {
        setSelectedCarreraId(nextId);
        const found = carreras.find(c => c.id_carrera === nextId);
        const mallaActiva = found?.mallas.find(m => m.activa) || found?.mallas[0];
        setSelectedMallaId(mallaActiva ? mallaActiva.id_malla : null);
    };

    const totalRdas = resumen?.perfil_egreso?.resultados.length ?? 0;
    const totalAsignaturas = resumen?.asignaturas.length ?? 0;

    if (loadingCarreras) {
        return (
            <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
                <div className="h-12 w-72 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                <div className="h-24 bg-slate-100 dark:bg-zinc-900 rounded-xl animate-pulse" />
                <div className="h-64 bg-slate-100 dark:bg-zinc-900 rounded-xl animate-pulse" />
            </div>
        );
    }

    if (carreras.length === 0 && !(canManageStructure && activeTab === 'autoridades')) {
        return (
            <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
                {canManageStructure && (
                    <div className="border-b border-slate-200 dark:border-zinc-800">
                        <nav
                            className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar"
                            aria-label="Secciones de gestión de carrera"
                        >
                            <button
                                type="button"
                                onClick={() => handleSelectTab('resultados')}
                                className="pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold whitespace-nowrap"
                            >
                                Carreras
                            </button>
                            <button
                                type="button"
                                onClick={() => handleSelectTab('autoridades')}
                                className="pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium whitespace-nowrap"
                            >
                                Autoridades por período
                            </button>
                        </nav>
                    </div>
                )}

                <div className="bento-card static p-10 text-center space-y-4">
                    <h1 className="text-lg font-semibold text-text-main">
                        {canManageStructure ? 'Sin carreras institucionales registradas' : 'Sin carrera asignada'}
                    </h1>
                    <p className="text-xs text-text-dim max-w-md mx-auto">
                        {canManageStructure
                            ? 'Aún no existen carreras institucionales registradas en SIGAFI. Puede crear la primera carrera desde aquí.'
                            : 'Su usuario no cuenta con una designación activa de Coordinación de Carrera en el registro institucional.'}
                    </p>
                    {canManageStructure && (
                        <div>
                            <button
                                type="button"
                                onClick={() => setIsCrearCarreraOpen(true)}
                                className="btn-brand"
                            >
                                Nueva carrera
                            </button>
                        </div>
                    )}
                </div>

                {canManageStructure && (
                    <CrearCarreraModal
                        isOpen={isCrearCarreraOpen}
                        onClose={() => setIsCrearCarreraOpen(false)}
                        onCreated={async creada => {
                            await fetchCarreras(creada.id_carrera, creada.mallas[0]?.id_malla ?? null);
                            handleSelectTab('resolucion');
                        }}
                    />
                )}
            </div>
        );
    }

    const isAutoridadesView = activeTab === 'autoridades' && canManageStructure;

    return (
        <PageContainer>
            <PageHeader
                title={isAutoridadesView ? 'Autoridades por Período' : 'Gestión de Carrera'}
                description={
                    isAutoridadesView
                        ? 'Define el Vicerrector Académico, el Coordinador Académico y los Coordinadores de Carrera vigentes por período académico.'
                        : 'Define el perfil de egreso, los resultados de aprendizaje, sus materias y los datos de la carrera.'
                }
                className="mb-0"
            >
                {!isAutoridadesView && (
                    <div className="flex flex-wrap items-center gap-3">
                        {carreras.length > 1 && (
                            <div className="w-64">
                                <GeistSelect
                                    value={selectedCarreraId ?? ''}
                                    onChange={val => handleChangeCarrera(Number(val))}
                                    options={carreras.map(c => ({
                                        value: c.id_carrera,
                                        label: c.activa ? c.nombre_carrera : `${c.nombre_carrera} (Inactiva)`
                                    }))}
                                    placeholder="Seleccionar carrera..."
                                />
                            </div>
                        )}

                        {carreraActiva && carreraActiva.mallas.length > 0 && (
                            <div className="min-w-[260px]">
                                <GeistSelect
                                    value={selectedMallaId ?? ''}
                                    onChange={val => setSelectedMallaId(Number(val))}
                                    options={carreraActiva.mallas.map(m => ({
                                        value: m.id_malla,
                                        label: m.activa ? `${m.descripcion} (Vigente)` : m.descripcion
                                    }))}
                                    placeholder="Seleccionar malla..."
                                />
                            </div>
                        )}

                        {canManageStructure && carreraActiva && (
                            <>
                                {mallaSeleccionada && !mallaSeleccionada.activa && (
                                    <button
                                        type="button"
                                        onClick={() => setConfirmActivarMallaOpen(true)}
                                        className="btn-vercel-secondary shrink-0"
                                    >
                                        Marcar como vigente
                                    </button>
                                )}
                                {mallaSeleccionada && (
                                    <button
                                        type="button"
                                        onClick={() => setIsEditarMallaOpen(true)}
                                        className="btn-vercel-secondary shrink-0"
                                    >
                                        Editar malla
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setIsCrearMallaOpen(true)}
                                    className="btn-vercel-secondary shrink-0"
                                >
                                    Nueva malla
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsCrearCarreraOpen(true)}
                                    className="btn-brand shrink-0"
                                >
                                    Nueva carrera
                                </button>
                            </>
                        )}
                    </div>
                )}
            </PageHeader>

            {/* Pestañas Claras sobre Riel Plano */}
            <div className="border-b border-slate-200 dark:border-zinc-800">
                <nav
                    className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar"
                    aria-label="Secciones de gestión de carrera"
                >
                    {(
                        [
                            { key: 'resultados', label: 'Resultados de la carrera', count: totalRdas },
                            { key: 'materias', label: 'Malla curricular', count: totalAsignaturas },
                            { key: 'resolucion', label: 'Datos de la carrera' },
                            ...(canManageAuthorities
                                ? [{ key: 'autoridades' as TabKey, label: 'Autoridades por período' }]
                                : [])
                        ] as Array<{ key: TabKey; label: string; count?: number }>
                    ).map(tab => {
                        const isActive = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => handleSelectTab(tab.key)}
                                className={`pb-2.5 pt-1 px-0.5 text-xs transition-colors cursor-pointer border-b-2 flex items-center gap-2 whitespace-nowrap ${
                                    isActive
                                        ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                }`}
                            >
                                <span>{tab.label}</span>
                                {typeof tab.count === 'number' && (
                                    <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                                        {tab.count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>
            </div>

            {/* Contenido Activo */}
            {activeTab === 'autoridades' && canManageAuthorities ? (
                <AutoridadesPeriodoTab
                    onAutoridadesChanged={async () => {
                        await fetchCarreras(selectedCarreraId ?? undefined, selectedMallaId);
                        await fetchResumen();
                    }}
                />
            ) : loadingResumen && !resumen ? (
                <div className="h-64 bg-slate-100 dark:bg-zinc-900 rounded-xl animate-pulse" />
            ) : !resumen ? (
                <div className="bento-card static p-8 text-center text-xs text-text-dim">
                    No se encontró una malla curricular registrada para la carrera seleccionada.
                </div>
            ) : (
                <>
                    {activeTab === 'resultados' && (
                        <PerfilYRdasTab resumen={resumen} onRefresh={fetchResumen} />
                    )}
                    {activeTab === 'materias' && (
                        <MateriasYRdasTab
                            resumen={resumen}
                            onRefresh={fetchResumen}
                            canManageStructure={canManageStructure}
                        />
                    )}
                    {activeTab === 'resolucion' && (
                        <ProyectoCesTab
                            resumen={resumen}
                            onRefresh={fetchResumen}
                            canManageStructure={canManageStructure}
                            onEstadoCarreraChanged={async () => {
                                await fetchCarreras(selectedCarreraId ?? undefined, selectedMallaId);
                                await fetchResumen();
                            }}
                        />
                    )}
                </>
            )}

            {canManageStructure && (
                <>
                    <CrearCarreraModal
                        isOpen={isCrearCarreraOpen}
                        onClose={() => setIsCrearCarreraOpen(false)}
                        onCreated={async creada => {
                            await fetchCarreras(creada.id_carrera, creada.mallas[0]?.id_malla ?? null);
                            setActiveTab('resolucion');
                        }}
                    />

                    {carreraActiva && (
                        <CrearMallaModal
                            isOpen={isCrearMallaOpen}
                            idCarrera={carreraActiva.id_carrera}
                            nombreCarrera={carreraActiva.nombre_carrera}
                            mallasExistentes={carreraActiva.mallas}
                            modalidadesCatalogo={resumen?.datos_sigafi?.modalidades_catalogo ?? []}
                            onClose={() => setIsCrearMallaOpen(false)}
                            onCreated={async nuevaMalla => {
                                await fetchCarreras(carreraActiva.id_carrera, nuevaMalla.id_malla);
                                setActiveTab('materias');
                            }}
                        />
                    )}

                    {carreraActiva && mallaSeleccionada && (
                        <EditarMallaModal
                            isOpen={isEditarMallaOpen}
                            idCarrera={carreraActiva.id_carrera}
                            nombreCarrera={carreraActiva.nombre_carrera}
                            malla={mallaSeleccionada}
                            modalidadesCatalogo={resumen?.datos_sigafi?.modalidades_catalogo ?? []}
                            onClose={() => setIsEditarMallaOpen(false)}
                            onUpdated={async mallaActualizada => {
                                await fetchCarreras(carreraActiva.id_carrera, mallaActualizada.id_malla);
                                await fetchResumen();
                            }}
                        />
                    )}

                    {confirmActivarMallaOpen && carreraActiva && mallaSeleccionada && (
                        <div
                            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="confirm-activar-malla-title"
                        >
                            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden animate-in zoom-in-95">
                                <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800">
                                    <h3
                                        id="confirm-activar-malla-title"
                                        className="text-base font-semibold text-slate-900 dark:text-zinc-100"
                                    >
                                        Cambiar malla vigente
                                    </h3>
                                </div>
                                <div className="px-6 py-5 text-xs text-slate-600 dark:text-zinc-300">
                                    <p>
                                        Se establecerá <strong>{mallaSeleccionada.descripcion}</strong> como la única malla vigente de{' '}
                                        <strong>{carreraActiva.nombre_carrera}</strong> en SIGAFI. Las mallas anteriores quedarán en estado histórico.
                                    </p>
                                </div>
                                <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setConfirmActivarMallaOpen(false)}
                                        disabled={activandoMalla}
                                        className="btn-vercel-secondary"
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleConfirmarActivarMalla}
                                        disabled={activandoMalla}
                                        className="btn-brand disabled:opacity-40"
                                    >
                                        {activandoMalla ? 'Actualizando...' : 'Confirmar vigencia'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            )}
        </PageContainer>
    );
};

export default GestionCarreraPage;
