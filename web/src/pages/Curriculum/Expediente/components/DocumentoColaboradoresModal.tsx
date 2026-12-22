import React, { useEffect, useState, useCallback } from 'react';
import { X, Search, Loader2 } from 'lucide-react';
import {
    documentPortfolioService,
    type DocumentColaborador,
    type DocenteDirectorioItem,
} from '../../../../services/documentPortfolioService';
import { useNotifications } from '../../../../api/NotificationsContext';
import { GeistSelect } from '../../../../components/Common/GeistSelect';

interface DocumentoColaboradoresModalProps {
    isOpen: boolean;
    onClose: () => void;
    instanceUuid: string | null;
    documentTitle: string;
    asignaturaNombre?: string | null;
    onChanged?: () => void;
}

const getInvitacionStatus = (estado: string) => {
    const lower = (estado || '').toLowerCase();
    if (lower === 'aceptado' || lower === 'aprobada') {
        return { label: 'Activo', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' };
    }
    if (lower === 'rechazado' || lower === 'rechazada') {
        return { label: 'Rechazado', dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' };
    }
    return { label: 'Invitación pendiente', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' };
};

export const DocumentoColaboradoresModal: React.FC<DocumentoColaboradoresModalProps> = ({
    isOpen,
    onClose,
    instanceUuid,
    documentTitle,
    asignaturaNombre,
    onChanged,
}) => {
    const { showToast } = useNotifications();
    const [colaboradores, setColaboradores] = useState<DocumentColaborador[]>([]);
    const [loadingColabs, setLoadingColabs] = useState(false);

    const [searchQuery, setSearchQuery] = useState('');
    const [directorio, setDirectorio] = useState<DocenteDirectorioItem[]>([]);
    const [loadingDir, setLoadingDir] = useState(false);
    const [selectedDocenteId, setSelectedDocenteId] = useState<string>('');
    const [selectedRol, setSelectedRol] = useState<string>('COAUTOR');
    const [inviting, setInviting] = useState(false);
    const [removingId, setRemovingId] = useState<number | null>(null);

    const loadColaboradores = useCallback(async () => {
        if (!instanceUuid) return;
        try {
            setLoadingColabs(true);
            const data = await documentPortfolioService.getColaboradores(instanceUuid);
            setColaboradores(data);
        } catch {
            setColaboradores([]);
        } finally {
            setLoadingColabs(false);
        }
    }, [instanceUuid]);

    useEffect(() => {
        if (isOpen && instanceUuid) {
            loadColaboradores();
            setSearchQuery('');
            setSelectedDocenteId('');
            setSelectedRol('COAUTOR');
        }
    }, [isOpen, instanceUuid, loadColaboradores]);

    useEffect(() => {
        if (!isOpen) return;
        let active = true;
        const timer = setTimeout(async () => {
            try {
                setLoadingDir(true);
                const list = await documentPortfolioService.getDocentesDirectorio(searchQuery);
                if (active) setDirectorio(list);
            } catch {
                if (active) setDirectorio([]);
            } finally {
                if (active) setLoadingDir(false);
            }
        }, 200);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [isOpen, searchQuery]);

    if (!isOpen || !instanceUuid) return null;

    const handleInvite = async () => {
        if (!selectedDocenteId || inviting) return;
        try {
            setInviting(true);
            const created = await documentPortfolioService.inviteColaborador(
                instanceUuid,
                selectedDocenteId,
                selectedRol
            );
            setColaboradores((prev) => {
                const filtered = prev.filter((c) => c.id_sigafi_docente !== created.id_sigafi_docente);
                return [created, ...filtered];
            });
            setSelectedDocenteId('');
            onChanged?.();
            showToast({
                title: 'Invitación enviada',
                body: `Se invitó a ${created.nombre_docente || created.id_sigafi_docente} a colaborar en este documento.`,
                type: 'success',
            });
        } catch {
            showToast({
                title: 'No se pudo invitar',
                body: 'Verifica que tengas permisos de titular sobre este documento.',
                type: 'error',
            });
        } finally {
            setInviting(false);
        }
    };

    const handleRemove = async (colab: DocumentColaborador) => {
        if (removingId !== null) return;
        try {
            setRemovingId(colab.id_colaborador);
            await documentPortfolioService.removeColaborador(instanceUuid, colab.id_colaborador);
            setColaboradores((prev) => prev.filter((c) => c.id_colaborador !== colab.id_colaborador));
            onChanged?.();
            showToast({
                title: 'Colaborador retirado',
                body: `${colab.nombre_docente || colab.id_sigafi_docente} fue retirado de este documento.`,
                type: 'info',
            });
        } catch {
            showToast({
                title: 'Error al retirar colaborador',
                body: 'No fue posible revocar el acceso en este momento.',
                type: 'error',
            });
        } finally {
            setRemovingId(null);
        }
    };

    const yaInvitados = new Set(
        colaboradores
            .filter((c) => c.estado_invitacion !== 'Rechazado')
            .map((c) => c.id_sigafi_docente)
    );

    const docentesFiltrados = directorio.filter((d) => !yaInvitados.has(d.id_sigafi));

    return (
        <div
            className="fixed inset-0 z-50 bg-black/50 dark:bg-black/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-colaboradores-title"
        >
            <button
                type="button"
                aria-label="Cerrar modal"
                className="absolute inset-0 cursor-pointer bg-transparent border-0"
                onClick={onClose}
            />
            <div
                className="relative z-10 w-full max-w-xl max-h-[90vh] flex flex-col bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden"
            >
                {/* Cabecera sólida */}
                <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-start justify-between gap-4 shrink-0">
                    <div className="min-w-0">
                        <h3
                            id="modal-colaboradores-title"
                            className="text-sm font-bold text-slate-900 dark:text-white truncate"
                        >
                            Colaboradores del documento
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                            {documentTitle}
                            {asignaturaNombre ? ` · ${asignaturaNombre}` : ''}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar modal"
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Cuerpo con scroll interno */}
                <div className="p-6 space-y-6 overflow-y-auto bg-white dark:bg-zinc-950">
                    {/* Sección 1: Invitar docente */}
                    <div className="space-y-3">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                            Invitar docente
                        </div>

                        <div className="relative">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Buscar docente por nombre, cédula o correo..."
                                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070f3]"
                            />
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <div className="flex-1 min-w-0">
                                <GeistSelect
                                    value={selectedDocenteId}
                                    onChange={(val) => setSelectedDocenteId(String(val))}
                                    options={
                                        loadingDir
                                            ? [{ value: '', label: 'Buscando docentes...' }]
                                            : docentesFiltrados.length === 0
                                                ? [{ value: '', label: 'Sin docentes disponibles' }]
                                                : [
                                                      { value: '', label: 'Seleccionar docente...' },
                                                      ...docentesFiltrados.map((d) => ({
                                                          value: d.id_sigafi,
                                                          label: d.nombre_completo,
                                                      })),
                                                  ]
                                    }
                                    placeholder="Seleccionar docente..."
                                    disabled={loadingDir || docentesFiltrados.length === 0}
                                />
                            </div>

                            <div className="w-full sm:w-36 shrink-0">
                                <GeistSelect
                                    value={selectedRol}
                                    onChange={(val) => setSelectedRol(String(val))}
                                    options={[
                                        { value: 'COAUTOR', label: 'Coautor' },
                                        { value: 'REVISOR', label: 'Revisor par' },
                                    ]}
                                    placeholder="Rol..."
                                />
                            </div>

                            <button
                                type="button"
                                onClick={handleInvite}
                                disabled={!selectedDocenteId || inviting}
                                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                            >
                                {inviting ? 'Invitando...' : 'Invitar'}
                            </button>
                        </div>
                    </div>

                    {/* Sección 2: Lista de colaboradores actuales en folio continuo */}
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Colaboradores asignados
                            </span>
                            <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 tabular-nums">
                                {colaboradores.length}
                            </span>
                        </div>

                        {loadingColabs ? (
                            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                                <Loader2 size={14} className="animate-spin text-[#0070f3]" />
                                <span>Cargando colaboradores...</span>
                            </div>
                        ) : colaboradores.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 dark:border-zinc-800 p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                                Este documento aún no tiene colaboradores externos asignados.
                            </div>
                        ) : (
                            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden">
                                {colaboradores.map((colab) => {
                                    const st = getInvitacionStatus(colab.estado_invitacion);
                                    const isRemoving = removingId === colab.id_colaborador;
                                    return (
                                        <div
                                            key={colab.id_colaborador}
                                            className="px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-zinc-950"
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                                                    {colab.nombre_docente || colab.id_sigafi_docente}
                                                </div>
                                                <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                                                    <span>
                                                        {colab.rol_colaboracion === 'REVISOR' ? 'Revisor par' : 'Coautor'}
                                                    </span>
                                                    <span className="text-slate-300 dark:text-zinc-700">·</span>
                                                    <span className={`inline-flex items-center gap-1.5 font-medium ${st.text}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                                                        <span>{st.label}</span>
                                                    </span>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={isRemoving}
                                                onClick={() => handleRemove(colab)}
                                                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 dark:hover:border-rose-900 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                                            >
                                                {isRemoving ? 'Retirando...' : 'Retirar'}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* Pie sólido */}
                <div className="px-6 py-3 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex justify-end shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                        Cerrar
                    </button>
                </div>
            </div>
        </div>
    );
};
