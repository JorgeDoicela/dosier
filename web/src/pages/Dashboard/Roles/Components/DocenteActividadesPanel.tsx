import React, { useMemo, useState, useEffect } from 'react';
import type { DocenteAsignaturaDto } from '../../../../services/docenteAsignaturasService';
import { Loader2 } from 'lucide-react';
import { recordRecentSubjectOpen } from '../../../../utils/recentSubjectStorage';
import { isPeaPendienteParaRol } from '../../../Curriculum/utils/peaStatusWorkflow';
import { SurfaceCard } from '../../../../components/Common/SurfaceCard';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import {
    extractSemesterOptions,
    groupItemsBySemester,
    matchesSemesterFilter
} from '../../../Curriculum/utils/semesterGrouping';
import { SemesterSectionList } from '../../../Curriculum/components/SemesterSectionGroup';

interface Props {
    materias: DocenteAsignaturaDto[];
    loading?: boolean;
    onIniciarPea: (asignacion: DocenteAsignaturaDto) => void;
    onContinuarPea: (asignacion: DocenteAsignaturaDto) => void;
    onAbrirExpediente?: (idExpediente: number) => void;
    onVerPortafolio?: () => void;
    creatingPeaId: number | null;
}

export const getAvanceDetalle = (estado: string) => {
    switch (estado) {
        case 'Aprobado':
        case 'Publicado':
            return {
                porcentaje: 100,
                etiqueta: '100% · Aprobado y Legalizado',
                colorBarra: 'bg-emerald-500',
                colorTexto: 'text-emerald-700 dark:text-emerald-300'
            };
        case 'RevisadoAcad':
            return {
                porcentaje: 90,
                etiqueta: '90% · Aprobado por Académica',
                colorBarra: 'bg-emerald-600',
                colorTexto: 'text-emerald-600 dark:text-emerald-400'
            };
        case 'RevisadoCoord':
            return {
                porcentaje: 75,
                etiqueta: '75% · Aprobado por Carrera',
                colorBarra: 'bg-[#0070f3]',
                colorTexto: 'text-[#0070f3] dark:text-blue-400'
            };
        case 'EnRevision':
            return {
                porcentaje: 50,
                etiqueta: '50% · En Revisión de Carrera',
                colorBarra: 'bg-[#0070f3]',
                colorTexto: 'text-[#0070f3] dark:text-blue-400'
            };
        case 'Corregido':
            return {
                porcentaje: 40,
                etiqueta: '40% · Corregido',
                colorBarra: 'bg-blue-500',
                colorTexto: 'text-blue-600 dark:text-blue-400'
            };
        case 'Observado':
            return {
                porcentaje: 30,
                etiqueta: '30% · Con Observaciones Pendientes',
                colorBarra: 'bg-amber-500',
                colorTexto: 'text-amber-700 dark:text-amber-300'
            };
        case 'Borrador':
            return {
                porcentaje: 25,
                etiqueta: '25% · En Formulación (Borrador)',
                colorBarra: 'bg-zinc-400 dark:bg-zinc-500',
                colorTexto: 'text-zinc-600 dark:text-zinc-300'
            };
        default:
            return {
                porcentaje: 0,
                etiqueta: '0% · Sin Iniciar',
                colorBarra: 'bg-slate-200 dark:bg-zinc-800',
                colorTexto: 'text-zinc-400 dark:text-zinc-500'
            };
    }
};

const getPortfolioProgress = (materia: DocenteAsignaturaDto) => {
    const total = materia.documentos_requeridos ?? 0;
    if (total <= 0 || !materia.estado_portafolio) {
        return getAvanceDetalle(materia.estado_pea);
    }

    const creados = materia.documentos_creados ?? 0;
    const aprobados = materia.documentos_aprobados ?? 0;
    const observados = materia.documentos_observados ?? 0;
    const enRevision = materia.documentos_en_revision ?? 0;
    const borradores = Math.max(0, creados - aprobados - observados - enRevision);

    const score =
        aprobados * 100 +
        enRevision * 60 +
        observados * 30 +
        borradores * 25;
    const porcentaje = Math.min(100, Math.round(score / total));

    if (observados > 0) {
        return {
            porcentaje,
            etiqueta: `${porcentaje}% · ${observados} con observaciones (${creados}/${total} docs)`,
            colorBarra: 'bg-amber-500',
            colorTexto: 'text-amber-700 dark:text-amber-300',
        };
    }
    if (aprobados >= total) {
        return {
            porcentaje: 100,
            etiqueta: `100% · Portafolio aprobado (${aprobados}/${total})`,
            colorBarra: 'bg-emerald-500',
            colorTexto: 'text-emerald-700 dark:text-emerald-300',
        };
    }
    if (creados > 0) {
        return {
            porcentaje,
            etiqueta: `${porcentaje}% · ${creados} de ${total} documentos creados`,
            colorBarra: 'bg-[#0070f3]',
            colorTexto: 'text-[#0070f3] dark:text-blue-400',
        };
    }
    return {
        porcentaje: 0,
        etiqueta: `0% · Sin iniciar (0/${total} documentos)`,
        colorBarra: 'bg-slate-200 dark:bg-zinc-800',
        colorTexto: 'text-zinc-400 dark:text-zinc-500',
    };
};

export const DocenteActividadesPanel: React.FC<Props> = ({
    materias,
    loading,
    onIniciarPea,
    onContinuarPea,
    onAbrirExpediente,
    onVerPortafolio,
    creatingPeaId
}) => {
    const [filterSemestre, setFilterSemestre] = useState<string>('todos');

    // Filtrar asignaturas pendientes de formulación/corrección y ordenar por prioridad de acción:
    // 1. Observadas, 2. No iniciadas, 3. Borradores
    const materiasOrdenadas = useMemo(() => {
        const priorityOrder: Record<string, number> = {
            'Observado': 1,
            'SinIniciar': 2,
            'NoIniciado': 2,
            '': 2,
            'EnProgreso': 3,
            'Borrador': 3,
            'EnRevision': 4
        };

        return materias
            .filter(m => {
                if (m.estado_portafolio) {
                    return m.estado_portafolio !== 'Aprobado' && m.estado_portafolio !== 'NoAplica';
                }
                return isPeaPendienteParaRol(m.estado_pea, 'dosier_docente');
            })
            .sort((a, b) => {
                const stA = a.estado_portafolio || a.estado_pea || '';
                const stB = b.estado_portafolio || b.estado_pea || '';
                const pA = priorityOrder[stA] ?? 99;
                const pB = priorityOrder[stB] ?? 99;
                if (pA !== pB) return pA - pB;
                return a.nombre_asignatura.localeCompare(b.nombre_asignatura);
            });
    }, [materias]);

    const semestresDisponibles = useMemo(
        () => extractSemesterOptions(materiasOrdenadas, m => ({ raw: m.nombre_nivel, idNivel: m.id_nivel })),
        [materiasOrdenadas]
    );

    useEffect(() => {
        if (filterSemestre !== 'todos' && !semestresDisponibles.some(s => s.value === filterSemestre)) {
            setFilterSemestre('todos');
        }
    }, [semestresDisponibles, filterSemestre]);

    const materiasFiltradas = useMemo(
        () => materiasOrdenadas.filter(m => matchesSemesterFilter(filterSemestre, m.nombre_nivel, m.id_nivel)),
        [materiasOrdenadas, filterSemestre]
    );

    const materiasPorSemestre = useMemo(
        () => groupItemsBySemester(materiasFiltradas, m => ({ raw: m.nombre_nivel, idNivel: m.id_nivel })),
        [materiasFiltradas]
    );

    return (
        <SurfaceCard padding="lg" className="space-y-4">
            {/* Cabecera del Panel */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                    Actividades y Portafolio
                </h2>
                <div className="flex items-center gap-3">
                    {semestresDisponibles.length > 0 && (
                        <div className="w-44">
                            <GeistSelect
                                value={filterSemestre}
                                onChange={val => setFilterSemestre(String(val))}
                                options={[
                                    { value: 'todos', label: 'Todos los Semestres' },
                                    ...semestresDisponibles.map(s => ({ value: s.value, label: s.label }))
                                ]}
                                placeholder="Semestre..."
                            />
                        </div>
                    )}
                    {onVerPortafolio && (
                        <button
                            type="button"
                            onClick={onVerPortafolio}
                            className="text-xs font-medium text-[#0070f3] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                        >
                            Ver portafolio completo
                        </button>
                    )}
                </div>
            </div>

            {/* Lista de Actividades por Asignatura agrupada verticalmente por semestre */}
            {loading ? (
                <div className="space-y-3 py-2">
                    <div className="h-20 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                    <div className="h-20 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                    <div className="h-20 bg-slate-100 dark:bg-zinc-900 rounded-lg animate-pulse" />
                </div>
            ) : materiasFiltradas.length === 0 ? (
                <div className="py-10 text-center text-zinc-500 text-xs rounded-lg border border-dashed border-slate-200 dark:border-zinc-800">
                    {filterSemestre !== 'todos'
                        ? 'No hay asignaturas pendientes en el semestre seleccionado.'
                        : materias.length > 0
                            ? 'Todas tus asignaturas asignadas ya fueron enviadas a revisión o aprobadas.'
                            : 'No se registran asignaturas asignadas en el período seleccionado.'}
                </div>
            ) : (
                <SemesterSectionList
                    groups={materiasPorSemestre}
                    variant="compact"
                    renderGroupContent={(groupMaterias) => (
                        <div className="divide-y divide-slate-100 dark:divide-zinc-900 -mx-2">
                            {groupMaterias.map(materia => {
                                const tienePea = Boolean(materia.id_pea && materia.id_pea > 0);
                                const isCreating = creatingPeaId === materia.id_asignacion;
                                const avance = getPortfolioProgress(materia);
                                const esObservado = materia.estado_portafolio === 'Observado' || materia.estado_pea === 'Observado';

                                const handleCardClick = () => {
                                    if (isCreating) return;
                                    recordRecentSubjectOpen(materia);
                                    if (materia.id_expediente && onAbrirExpediente) {
                                        onAbrirExpediente(materia.id_expediente);
                                        return;
                                    }
                                    if (tienePea) {
                                        onContinuarPea(materia);
                                    } else {
                                        onIniciarPea(materia);
                                    }
                                };

                                const accionTexto = tienePea
                                    ? (esObservado
                                        ? 'Corregir PEA'
                                        : materia.estado_pea === 'Aprobado'
                                        ? 'Ver PEA'
                                        : 'Continuar PEA')
                                    : 'Elaborar PEA';

                                return (
                                    <div
                                        key={materia.id_asignacion}
                                        onClick={handleCardClick}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handleCardClick();
                                            }
                                        }}
                                        tabIndex={0}
                                        role="button"
                                        aria-label={`${accionTexto} de ${materia.nombre_asignatura}`}
                                        className={`py-4 px-3 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer select-none space-y-2.5 ${
                                            esObservado ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''
                                        }`}
                                    >
                                        {/* Fila Superior: Título y Datos de la Asignatura */}
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                                                    <span className="truncate">{materia.nombre_carrera}</span>
                                                    <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                    <span>Paralelo {materia.paralelo}</span>
                                                </div>

                                                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-snug group-hover:text-[#0070f3] transition-colors">
                                                    {materia.nombre_asignatura}
                                                </h3>
                                            </div>

                                            {/* Botón de Acción Directa sin iconos decorativos */}
                                            <div className="shrink-0 pt-0.5 sm:pt-0">
                                                {materia.id_expediente && onAbrirExpediente ? (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            recordRecentSubjectOpen(materia);
                                                            onAbrirExpediente(materia.id_expediente!);
                                                        }}
                                                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                                                            esObservado
                                                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                                : 'bg-[#0070f3] hover:bg-[#005bb5] text-white'
                                                        }`}
                                                    >
                                                        {esObservado ? 'Corregir' : 'Portafolio'}
                                                    </button>
                                                ) : isCreating ? (
                                                    <span className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white opacity-75 inline-flex items-center gap-1.5">
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        <span>Iniciando...</span>
                                                    </span>
                                                ) : (
                                                    <span
                                                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-block ${
                                                            esObservado
                                                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                                : 'bg-[#0070f3] hover:bg-[#005bb5] text-white'
                                                        }`}
                                                    >
                                                        {accionTexto}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Barra de Progreso y Estado */}
                                        <div className="space-y-1 pt-1">
                                            <div className="flex items-center justify-end text-xs">
                                                <span className={`font-mono text-xs font-semibold ${avance.colorTexto}`}>
                                                    {avance.etiqueta}
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${avance.colorBarra}`}
                                                    style={{ width: `${avance.porcentaje}%` }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                />
            )}
        </SurfaceCard>
    );
};
