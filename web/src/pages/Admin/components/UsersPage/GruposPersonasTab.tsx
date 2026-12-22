import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Search, X } from 'lucide-react';
import { emailService, type EmailGrupoDto, type EmailRecipientOptionDto } from '../../../../services/emailService';
import { getCarrerasInstitucionales } from '../../../../services/carrerasService';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { useNotifications } from '../../../../api/NotificationsContext';
import { useConfirm } from '../../../../api/ConfirmContext';

interface GrupoItem {
    idGrupo: number;
    nombre: string;
    descripcion: string;
    idCarrera: number | null;
    nombreCarrera: string | null;
    soloElegibles: boolean;
    miembrosUserIds: number[];
    miembros: Array<{ idUsuario: number; nombreCompleto: string; email: string; elegible: boolean }>;
}

const mapGrupo = (g: EmailGrupoDto): GrupoItem => ({
    idGrupo: Number(g.id_grupo ?? g.idGrupo ?? 0),
    nombre: String(g.nombre || ''),
    descripcion: String(g.descripcion || ''),
    idCarrera: (g.id_carrera ?? g.idCarrera ?? null) as number | null,
    nombreCarrera: (g.nombre_carrera ?? g.nombreCarrera ?? null) as string | null,
    soloElegibles: Boolean(g.solo_elegibles ?? g.soloElegibles ?? false),
    miembrosUserIds: (g.miembros_user_ids ?? g.miembrosUserIds ?? []).map(Number),
    miembros: (g.miembros ?? []).map(m => ({
        idUsuario: Number(m.id_usuario ?? m.idUsuario ?? 0),
        nombreCompleto: String(m.nombre_completo ?? m.nombreCompleto ?? ''),
        email: String(m.email ?? ''),
        elegible: m.elegible === undefined ? true : Boolean(m.elegible)
    }))
});

export const GruposPersonasTab: React.FC = () => {
    const { addToast } = useNotifications();
    const confirm = useConfirm();

    const [grupos, setGrupos] = useState<GrupoItem[]>([]);
    const [carreras, setCarreras] = useState<Array<{ idCarrera: number; nombre: string }>>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editing, setEditing] = useState<GrupoItem | null>(null);
    const [saving, setSaving] = useState(false);

    const [nombre, setNombre] = useState('');
    const [descripcion, setDescripcion] = useState('');
    const [idCarrera, setIdCarrera] = useState('');
    const [soloElegibles, setSoloElegibles] = useState(false);
    const [miembrosSeleccionados, setMiembrosSeleccionados] = useState<Array<{ idUsuario: number; nombreCompleto: string; email: string; elegible: boolean }>>([]);

    const [memberQuery, setMemberQuery] = useState('');
    const [memberResults, setMemberResults] = useState<EmailRecipientOptionDto[]>([]);
    const [searchingMembers, setSearchingMembers] = useState(false);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const [gList, cList] = await Promise.all([
                emailService.getGroups(),
                getCarrerasInstitucionales().catch(() => [])
            ]);
            setGrupos((gList || []).map(mapGrupo).filter(g => g.idGrupo > 0));
            setCarreras(
                (cList || []).map((c: any) => ({
                    idCarrera: Number(c.id_carrera ?? c.idCarrera ?? 0),
                    nombre: String(c.nombre ?? c.carrera1 ?? '')
                })).filter(c => c.idCarrera > 0)
            );
        } catch {
            addToast('Error de carga', 'No se pudieron cargar los grupos de personas.', 'error');
        } finally {
            setLoading(false);
        }
    }, [addToast]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    useEffect(() => {
        if (!isModalOpen) return;
        const timer = setTimeout(async () => {
            setSearchingMembers(true);
            try {
                const res = await emailService.searchRecipients({
                    search: memberQuery.trim() || undefined,
                    carreraId: idCarrera || undefined,
                    limit: 30,
                    soloElegibles: soloElegibles || undefined
                });
                setMemberResults(res.filter(r => Number(r.id_usuario ?? r.idUsuario ?? 0) > 0));
            } catch {
                setMemberResults([]);
            } finally {
                setSearchingMembers(false);
            }
        }, 200);
        return () => clearTimeout(timer);
    }, [isModalOpen, memberQuery, idCarrera, soloElegibles]);

    const openCreate = () => {
        setEditing(null);
        setNombre('');
        setDescripcion('');
        setIdCarrera('');
        setSoloElegibles(false);
        setMiembrosSeleccionados([]);
        setMemberQuery('');
        setIsModalOpen(true);
    };

    const openEdit = (g: GrupoItem) => {
        setEditing(g);
        setNombre(g.nombre);
        setDescripcion(g.descripcion);
        setIdCarrera(g.idCarrera ? String(g.idCarrera) : '');
        setSoloElegibles(g.soloElegibles);
        setMiembrosSeleccionados(g.miembros);
        setMemberQuery('');
        setIsModalOpen(true);
    };

    const toggleMember = (cand: EmailRecipientOptionDto) => {
        const uid = Number(cand.id_usuario ?? cand.idUsuario ?? 0);
        if (uid <= 0) return;
        setMiembrosSeleccionados(prev => {
            if (prev.some(m => m.idUsuario === uid)) {
                return prev.filter(m => m.idUsuario !== uid);
            }
            return [
                ...prev,
                {
                    idUsuario: uid,
                    nombreCompleto: String(cand.nombre_completo ?? cand.nombreCompleto ?? ''),
                    email: cand.email,
                    elegible: cand.elegible === undefined ? true : Boolean(cand.elegible)
                }
            ];
        });
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!nombre.trim()) return;
        setSaving(true);
        try {
            const payload = {
                nombre: nombre.trim(),
                descripcion: descripcion.trim() || null,
                id_carrera: idCarrera ? Number(idCarrera) : null,
                solo_elegibles: soloElegibles,
                activo: true,
                miembros_user_ids: miembrosSeleccionados.map(m => m.idUsuario)
            };
            if (editing) {
                await emailService.updateGroup(editing.idGrupo, payload);
                addToast('Grupo actualizado', `Se actualizó el grupo "${nombre.trim()}".`, 'success');
            } else {
                await emailService.createGroup(payload);
                addToast('Grupo creado', `Se creó el grupo "${nombre.trim()}".`, 'success');
            }
            setIsModalOpen(false);
            await loadData();
        } catch (err: any) {
            addToast('Error al guardar', err?.response?.data?.message || 'No se pudo guardar el grupo.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (g: GrupoItem) => {
        const ok = await confirm({
            title: 'Eliminar grupo',
            message: `¿Desea eliminar el grupo "${g.nombre}"?`,
            confirmText: 'Eliminar',
            cancelText: 'Cancelar',
            variant: 'destructive'
        });
        if (!ok) return;
        try {
            await emailService.deleteGroup(g.idGrupo);
            addToast('Grupo eliminado', `Se eliminó "${g.nombre}".`, 'success');
            await loadData();
        } catch {
            addToast('Error', 'No se pudo eliminar el grupo.', 'error');
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Organice docentes y personal en grupos reutilizables para comunicaciones y filtros por carrera o elegibilidad.
                </p>
                <button
                    type="button"
                    onClick={openCreate}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
                >
                    <Plus size={14} /> Nuevo grupo
                </button>
            </div>

            <div className="overflow-x-auto border border-slate-200/90 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950">
                <table className="w-full text-left border-collapse min-w-[720px]">
                    <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200/90 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                            <th className="p-4">Grupo</th>
                            <th className="p-4">Carrera</th>
                            <th className="p-4">Elegibilidad</th>
                            <th className="p-4">Miembros</th>
                            <th className="p-4 text-right">Acciones</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                        {loading ? (
                            <tr>
                                <td colSpan={5} className="p-8 text-center text-slate-400">Cargando grupos...</td>
                            </tr>
                        ) : grupos.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="p-10 text-center text-slate-500 dark:text-zinc-400">
                                    No hay grupos creados todavía.
                                </td>
                            </tr>
                        ) : (
                            grupos.map(g => (
                                <tr key={g.idGrupo} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/60 transition-colors">
                                    <td className="p-4">
                                        <div className="font-semibold text-slate-900 dark:text-white">{g.nombre}</div>
                                        {g.descripcion && (
                                            <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{g.descripcion}</div>
                                        )}
                                    </td>
                                    <td className="p-4 text-slate-600 dark:text-zinc-300">
                                        {g.nombreCarrera || 'Institucional'}
                                    </td>
                                    <td className="p-4">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300">
                                            <span className={`w-1.5 h-1.5 rounded-full ${g.soloElegibles ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                                            {g.soloElegibles ? 'Solo elegibles' : 'Todos los miembros'}
                                        </span>
                                    </td>
                                    <td className="p-4 font-mono text-slate-700 dark:text-zinc-300">
                                        {g.miembrosUserIds.length}
                                    </td>
                                    <td className="p-4 text-right">
                                        <div className="flex justify-end gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => openEdit(g)}
                                                className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                                title="Editar grupo"
                                            >
                                                <Edit2 size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(g)}
                                                className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-500 hover:text-rose-600 cursor-pointer"
                                                title="Eliminar grupo"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
                    <div className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
                        <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                {editing ? 'Editar grupo de personas' : 'Nuevo grupo de personas'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsModalOpen(false)}
                                className="text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
                            <div className="p-6 space-y-4 overflow-y-auto bg-white dark:bg-zinc-950">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label htmlFor="grupo-personas-nombre" className="text-[11px] font-mono uppercase tracking-wider text-slate-500">Nombre *</label>
                                        <input
                                            id="grupo-personas-nombre"
                                            required
                                            type="text"
                                            value={nombre}
                                            onChange={e => setNombre(e.target.value)}
                                            placeholder="Ej: Comisión Curricular Software"
                                            className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <span className="block text-[11px] font-mono uppercase tracking-wider text-slate-500">Carrera (opcional)</span>
                                        <GeistSelect
                                            value={idCarrera}
                                            onChange={setIdCarrera}
                                            placeholder="Institucional (todas)"
                                            options={[
                                                { value: '', label: 'Institucional (todas)' },
                                                ...carreras.map(c => ({ value: String(c.idCarrera), label: c.nombre }))
                                            ]}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label htmlFor="grupo-personas-descripcion" className="text-[11px] font-mono uppercase tracking-wider text-slate-500">Descripción</label>
                                    <input
                                        id="grupo-personas-descripcion"
                                        type="text"
                                        value={descripcion}
                                        onChange={e => setDescripcion(e.target.value)}
                                        placeholder="Propósito del grupo..."
                                        className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                    />
                                </div>

                                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={soloElegibles}
                                        onChange={e => setSoloElegibles(e.target.checked)}
                                        className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3]"
                                    />
                                    <span>Solo incluir personas elegibles al enviar correos a este grupo</span>
                                </label>

                                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                                            Miembros ({miembrosSeleccionados.length})
                                        </span>
                                    </div>

                                    {miembrosSeleccionados.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {miembrosSeleccionados.map(m => (
                                                <button
                                                    key={m.idUsuario}
                                                    type="button"
                                                    onClick={() => setMiembrosSeleccionados(prev => prev.filter(x => x.idUsuario !== m.idUsuario))}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-zinc-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-800 dark:text-zinc-200 cursor-pointer"
                                                >
                                                    <span>{m.nombreCompleto}</span>
                                                    <X size={12} />
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    <div className="relative">
                                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={memberQuery}
                                            onChange={e => setMemberQuery(e.target.value)}
                                            placeholder="Buscar persona por nombre o correo..."
                                            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-[#0070f3]"
                                        />
                                    </div>

                                    <div className="border border-slate-200 dark:border-zinc-800 rounded-lg divide-y divide-slate-100 dark:divide-zinc-800 max-h-48 overflow-y-auto bg-white dark:bg-zinc-950">
                                        {searchingMembers ? (
                                            <div className="p-3 text-xs text-slate-400 text-center">Buscando...</div>
                                        ) : memberResults.length === 0 ? (
                                            <div className="p-3 text-xs text-slate-400 text-center">Sin resultados</div>
                                        ) : (
                                            memberResults.map(r => {
                                                const uid = Number(r.id_usuario ?? r.idUsuario ?? 0);
                                                const isSelected = miembrosSeleccionados.some(m => m.idUsuario === uid);
                                                const elig = r.elegible === undefined ? true : Boolean(r.elegible);
                                                return (
                                                    <button
                                                        key={uid}
                                                        type="button"
                                                        onClick={() => toggleMember(r)}
                                                        className="w-full px-3 py-2 text-left flex items-center justify-between hover:bg-slate-50 dark:hover:bg-zinc-900 text-xs cursor-pointer"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="font-medium text-slate-900 dark:text-white truncate">
                                                                {r.nombre_completo ?? r.nombreCompleto}
                                                            </div>
                                                            <div className="text-[11px] font-mono text-slate-400 truncate">
                                                                {r.email} {!elig ? '· No elegible' : ''}
                                                            </div>
                                                        </div>
                                                        <span className={`text-xs font-medium shrink-0 ml-2 ${isSelected ? 'text-[#0070f3]' : 'text-slate-400'}`}>
                                                            {isSelected ? 'Agregado' : 'Agregar'}
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="px-6 py-3.5 bg-zinc-50 dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving || !nombre.trim()}
                                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0070f3] text-white hover:bg-[#005bb5] disabled:opacity-40 cursor-pointer"
                                >
                                    {saving ? 'Guardando...' : 'Guardar grupo'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
