import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    carreraCurricularService,
    type CarreraGestionableDto,
    type GobernanzaCarreraResumenDto
} from '../../../services/carreraCurricularService';
import { GeistSelect } from '../../../components/Common/GeistSelect';
import { useNotifications } from '../../../api/NotificationsContext';
import { PerfilYRdasTab } from './components/PerfilYRdasTab';
import { MateriasYRdasTab } from './components/MateriasYRdasTab';
import { ProyectoCesTab } from './components/ProyectoCesTab';

type TabKey = 'resultados' | 'materias' | 'resolucion';

export const GestionCarreraPage: React.FC = () => {
    const { addToast } = useNotifications();

    const [carreras, setCarreras] = useState<CarreraGestionableDto[]>([]);
    const [selectedCarreraId, setSelectedCarreraId] = useState<number | null>(null);
    const [selectedMallaId, setSelectedMallaId] = useState<number | null>(null);
    const [resumen, setResumen] = useState<GobernanzaCarreraResumenDto | null>(null);

    const [loadingCarreras, setLoadingCarreras] = useState(true);
    const [loadingResumen, setLoadingResumen] = useState(false);
    const [activeTab, setActiveTab] = useState<TabKey>('resultados');

    useEffect(() => {
        let mounted = true;
        setLoadingCarreras(true);
        carreraCurricularService
            .getMisCarrerasGestionables()
            .then(list => {
                if (!mounted) return;
                setCarreras(list);
                if (list.length > 0) {
                    const first = list[0];
                    setSelectedCarreraId(first.id_carrera);
                    const mallaActiva = first.mallas.find(m => m.activa) || first.mallas[0];
                    setSelectedMallaId(mallaActiva ? mallaActiva.id_malla : null);
                }
            })
            .catch(() => {
                if (!mounted) return;
                addToast('Error de carga', 'No se pudieron cargar las carreras asignadas.', 'error');
            })
            .finally(() => {
                if (mounted) setLoadingCarreras(false);
            });
        return () => {
            mounted = false;
        };
    }, [addToast]);

    const carreraActiva = useMemo(
        () => carreras.find(c => c.id_carrera === selectedCarreraId) ?? null,
        [carreras, selectedCarreraId]
    );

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
            <div className="space-y-6 p-1">
                <div className="h-8 w-64 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                <div className="h-24 bg-slate-100 dark:bg-zinc-900 rounded-xl animate-pulse" />
                <div className="h-64 bg-slate-100 dark:bg-zinc-900 rounded-xl animate-pulse" />
            </div>
        );
    }

    if (carreras.length === 0) {
        return (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-10 text-center space-y-2">
                <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Sin carrera asignada
                </h1>
                <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                    Su usuario no cuenta con una designación activa de Coordinación de Carrera en el registro institucional.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Cabecera Directa */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Gestión de Carrera
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Define el perfil de egreso, los resultados de aprendizaje (RDAs), sus materias y los datos de la carrera.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {carreras.length > 1 && (
                        <div className="w-64">
                            <GeistSelect
                                value={selectedCarreraId ?? ''}
                                onChange={val => handleChangeCarrera(Number(val))}
                                options={carreras.map(c => ({
                                    value: c.id_carrera,
                                    label: c.nombre_carrera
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
                </div>
            </div>

            {/* 3 Pestañas Claras sobre Riel Plano */}
            <div className="border-b border-slate-200 dark:border-zinc-800">
                <nav
                    className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar"
                    aria-label="Secciones de gestión de carrera"
                >
                    {(
                        [
                            { key: 'resultados', label: 'Resultados de la carrera', count: totalRdas },
                            { key: 'materias', label: 'Materias y RDAs', count: totalAsignaturas },
                            { key: 'resolucion', label: 'Datos de la carrera' }
                        ] as Array<{ key: TabKey; label: string; count?: number }>
                    ).map(tab => {
                        const isActive = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setActiveTab(tab.key)}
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
            {loadingResumen && !resumen ? (
                <div className="h-64 bg-slate-100 dark:bg-zinc-900 rounded-xl animate-pulse" />
            ) : !resumen ? (
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-8 text-center text-xs text-slate-500">
                    No se encontró una malla curricular registrada en SIGAFI para la carrera seleccionada.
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
                            onGoToRdas={() => setActiveTab('resultados')}
                        />
                    )}
                    {activeTab === 'resolucion' && (
                        <ProyectoCesTab resumen={resumen} onRefresh={fetchResumen} />
                    )}
                </>
            )}
        </div>
    );
};

export default GestionCarreraPage;
