import React, { useState, useEffect, useCallback, useRef } from 'react';
import { emailService } from '../../../../services/emailService';
import { CheckCircle2, Loader2, Search, ChevronDown, X } from 'lucide-react';
import type { Carrera, EmailEngineScope, PeriodoAcademicoItem } from '../emailEngineTypes';
import EmailGroupSelector from './EmailGroupSelector';
import { GeistSelect } from '../../../../components/Common/GeistSelect';

export interface SelectedPerson {
    idUsuario?: number;
    nombre: string;
    email: string;
    tipo: string;
    carrera?: string;
    elegible?: boolean;
}

export const USER_TYPES = [
    { value: 'DOCENTE', label: 'Docente' },
    { value: 'ADMINISTRATIVO', label: 'Autoridades y Personal Administrativo' }
];

export const ROLE_OPTIONS = [
    { value: 'dosier_docente', label: 'Docentes' },
    { value: 'dosier_coord_carrera', label: 'Coordinadores de Carrera' },
    { value: 'dosier_coord_acad', label: 'Coordinación Académica' },
    { value: 'dosier_vicerrector', label: 'Vicerrectorado Académico' },
    { value: 'dosier_admin', label: 'Administradores DOSIER' }
];

export const TYPE_BADGE: Record<string, string> = {
    DOCENTE: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    ADMINISTRATIVO: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
    ESTUDIANTE: 'bg-green-500/10 text-green-600 dark:text-green-400'
};

export interface RecipientPickerProps {
    scope: EmailEngineScope;
    carreras: Carrera[];
    periodos: PeriodoAcademicoItem[];
    selected: SelectedPerson[];
    onSelected: (people: SelectedPerson[]) => void;
    selectedGroupIds?: number[];
    onSelectedGroupIds?: React.Dispatch<React.SetStateAction<number[]>>;
    soloElegibles?: boolean;
    onSoloElegibles?: (val: boolean) => void;
    broadcastRole: string;
    onBroadcastRole: (role: string) => void;
    broadcastCarreraId: string;
    onBroadcastCarreraId: (id: string) => void;
    selectedCarreraIds: number[];
    onSelectedCarreraIds: React.Dispatch<React.SetStateAction<number[]>>;
    selectedModalidadIds: number[];
    onSelectedModalidadIds: React.Dispatch<React.SetStateAction<number[]>>;
    selectedPeaEstado: string;
    onSelectedPeaEstado: (estado: string) => void;
    selectedPeriodoFiltro: string;
    onSelectedPeriodoFiltro: (periodoId: string) => void;
}

const mapApiUserToPerson = (u: Record<string, unknown>): SelectedPerson => ({
    idUsuario: (u.id_usuario ?? u.idUsuario) as number | undefined,
    nombre: String(u.nombre_completo ?? u.nombreCompleto ?? u.nombre ?? 'Sin nombre').trim(),
    email: String(u.email ?? u.email_institucional ?? '').trim(),
    tipo: String(u.type ?? u.tipo ?? 'DOCENTE'),
    carrera: String(u.departamento ?? u.carrera ?? u.cargo_instituto ?? '').trim(),
    elegible: u.elegible === undefined ? true : Boolean(u.elegible)
});

const personKey = (p: SelectedPerson) =>
    p.idUsuario
        ? `usr-${p.idUsuario}-${p.tipo}`
        : `name-${p.nombre.toLowerCase().replace(/\s+/g, '-')}-${p.tipo}`;

/** Puede enviarse si tiene correo visible o cuenta DOSIER (idUsuario). */
const canSelectPerson = (p: SelectedPerson) =>
    Boolean(p.email?.includes('@')) || (p.idUsuario != null && p.idUsuario > 0);

export const RecipientPicker: React.FC<RecipientPickerProps> = ({
    scope, carreras, periodos, selected, onSelected,
    selectedGroupIds = [], onSelectedGroupIds,
    soloElegibles = false, onSoloElegibles,
    broadcastRole, onBroadcastRole,
    broadcastCarreraId, onBroadcastCarreraId,
    selectedCarreraIds, onSelectedCarreraIds,
    selectedModalidadIds, onSelectedModalidadIds,
    selectedPeaEstado, onSelectedPeaEstado,
    selectedPeriodoFiltro, onSelectedPeriodoFiltro
}) => {
    const [mode, setMode] = useState<'personas' | 'difusion'>('personas');
    const [query, setQuery] = useState('');
    const [filterType, setFilterType] = useState('DOCENTE');
    const [filterCarreraId, setFilterCarreraId] = useState('');
    const [results, setResults] = useState<SelectedPerson[]>([]);
    const [savedGroups, setSavedGroups] = useState<Array<{ idGrupo: number; nombre: string; totalMiembros: number; nombreCarrera?: string | null; soloElegibles: boolean }>>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const allowedRoleOptions = ROLE_OPTIONS.filter(r =>
        scope.isGlobalScope || scope.allowedBroadcastRoles.includes(r.value)
    );

    const availableUserTypes = scope.isGlobalScope
        ? USER_TYPES
        : USER_TYPES.filter(t => t.value === 'DOCENTE');

    // Si es Coordinador de Carrera y activa grupos, preseleccionar rol Docente y carrera única automáticamente
    useEffect(() => {
        if (!scope.isGlobalScope && mode === 'difusion') {
            if (!broadcastRole && allowedRoleOptions.length > 0) {
                onBroadcastRole(allowedRoleOptions[0].value);
            }
            if (carreras.length === 1 && selectedCarreraIds.length === 0) {
                onSelectedCarreraIds([carreras[0].idCarrera]);
            }
        }
    }, [scope.isGlobalScope, mode, carreras, selectedCarreraIds.length, onSelectedCarreraIds, broadcastRole, onBroadcastRole, allowedRoleOptions]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        emailService.getGroups()
            .then(list => {
                setSavedGroups(
                    (Array.isArray(list) ? list : []).map(g => ({
                        idGrupo: Number(g.id_grupo ?? g.idGrupo ?? 0),
                        nombre: String(g.nombre || ''),
                        totalMiembros: Number(g.total_miembros ?? g.totalMiembros ?? 0),
                        nombreCarrera: (g.nombre_carrera ?? g.nombreCarrera ?? null) as string | null,
                        soloElegibles: Boolean(g.solo_elegibles ?? g.soloElegibles ?? false)
                    })).filter(g => g.idGrupo > 0)
                );
            })
            .catch(() => setSavedGroups([]));
    }, []);

    const searchUsers = useCallback(async (q: string, type: string, carreraId: string, onlyElig: boolean) => {
        setSearching(true);
        setSearchError(null);
        try {
            const raw = await emailService.searchRecipients({
                search: q.trim() || undefined,
                type: type || undefined,
                carreraId: carreraId || undefined,
                limit: 50,
                soloElegibles: onlyElig || undefined
            });
            const mapped = (Array.isArray(raw) ? raw : []).map((u) =>
                mapApiUserToPerson(u as unknown as Record<string, unknown>)
            );
            mapped.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
            setResults(mapped);
        } catch {
            setResults([]);
            setSearchError('No se pudo cargar la nómina de destinatarios.');
        } finally {
            setSearching(false);
        }
    }, []);

    useEffect(() => {
        clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(
            () => searchUsers(query, filterType, filterCarreraId, soloElegibles),
            query.trim() ? 280 : 80
        );
        return () => clearTimeout(debounceRef.current);
    }, [query, filterType, filterCarreraId, soloElegibles, searchUsers]);

    const add = (p: SelectedPerson) => {
        if (!canSelectPerson(p)) return;
        const key = personKey(p);
        if (!selected.some(s => personKey(s) === key)) {
            onSelected([...selected, p]);
        }
    };

    const remove = (p: SelectedPerson) => {
        const targetKey = personKey(p);
        onSelected(selected.filter(s => personKey(s) !== targetKey));
    };

    const hasGroupSelection = Boolean(
        selectedGroupIds.length > 0 ||
        broadcastRole ||
        broadcastCarreraId ||
        selectedCarreraIds.length > 0 ||
        selectedModalidadIds.length > 0 ||
        selectedPeaEstado
    );

    const toggleSavedGroup = (idGrupo: number) => {
        if (!onSelectedGroupIds) return;
        onSelectedGroupIds(prev =>
            prev.includes(idGrupo) ? prev.filter(id => id !== idGrupo) : [...prev, idGrupo]
        );
    };

    // Cambio de pestaña NO destructivo: permite combinar personas específicas + grupos guardados + segmentación dinámica
    const handleModeChange = (nextMode: 'personas' | 'difusion') => {
        if (nextMode === mode) return;
        setMode(nextMode);
    };

    const summaryParts: string[] = [];
    if (selected.length > 0) summaryParts.push(`${selected.length} persona${selected.length > 1 ? 's' : ''}`);
    if (selectedGroupIds.length > 0) summaryParts.push(`${selectedGroupIds.length} grupo${selectedGroupIds.length > 1 ? 's' : ''}`);
    if (broadcastRole || broadcastCarreraId || selectedCarreraIds.length > 0 || selectedModalidadIds.length > 0 || selectedPeaEstado) {
        summaryParts.push('segmentación');
    }
    const totalDestinatarios = summaryParts.length > 0 ? summaryParts.join(' · ') : 'Sin destinatarios';

    return (
        <div className="space-y-3 pt-1">
            {/* Mode tabs — Riel plano Modern Enterprise Docs */}
            <div className="border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                <nav className="-mb-px flex items-center gap-6 overflow-x-auto overflow-y-hidden no-scrollbar" aria-label="Modo de selección de destinatarios">
                    {(['personas', 'difusion'] as const).map(m => (
                        <button
                            key={m}
                            type="button"
                            onClick={() => handleModeChange(m)}
                            className={`pb-2 pt-0.5 px-0.5 text-xs transition-colors cursor-pointer border-b-2 whitespace-nowrap ${mode === m
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                                }`}
                        >
                            {m === 'personas' ? 'Personas y grupos' : 'Segmentación dinámica'}
                        </button>
                    ))}
                </nav>
                <div className="flex items-center gap-3 shrink-0 pb-2">
                    {onSoloElegibles && (
                        <label className="inline-flex items-center gap-1.5 text-xs text-text-dim cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={soloElegibles}
                                onChange={e => onSoloElegibles(e.target.checked)}
                                className="rounded border-slate-300 dark:border-zinc-700 text-[#0070f3] focus:ring-[#0070f3]"
                            />
                            <span>Solo elegibles</span>
                        </label>
                    )}
                    <span className="text-xs text-text-dim">
                        {totalDestinatarios}
                    </span>
                </div>
            </div>

            {/* ── MODO PERSONAS Y GRUPOS ── */}
            {mode === 'personas' && (
                <div className="space-y-3">
                    {savedGroups.length > 0 && onSelectedGroupIds && (
                        <div className="space-y-1.5">
                            <span className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                                Grupos de personas
                            </span>
                            <div className="flex flex-wrap gap-2">
                                {savedGroups.map(g => {
                                    const active = selectedGroupIds.includes(g.idGrupo);
                                    return (
                                        <button
                                            key={g.idGrupo}
                                            type="button"
                                            onClick={() => toggleSavedGroup(g.idGrupo)}
                                            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                                                active
                                                    ? 'bg-[#0070f3] text-white border-[#0070f3]'
                                                    : 'bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800'
                                            }`}
                                        >
                                            {g.nombre} ({g.totalMiembros})
                                            {g.nombreCarrera ? ` · ${g.nombreCarrera}` : ''}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    {(scope.isGlobalScope || availableUserTypes.length > 1 || carreras.length > 1) && (
                        <div className={`grid grid-cols-1 ${(scope.isGlobalScope || availableUserTypes.length > 1) && carreras.length > 1 ? 'sm:grid-cols-2' : ''} gap-3`}>
                            {(scope.isGlobalScope || availableUserTypes.length > 1) && (
                                <div className="space-y-1">
                                    <label className="text-xs font-medium text-text-dim">Tipo</label>
                                    <GeistSelect
                                        size="sm"
                                        className="w-full"
                                        placeholder="Todos los tipos"
                                        value={filterType}
                                        onChange={val => setFilterType(String(val))}
                                    >
                                        {scope.isGlobalScope && <option value="">Todos los tipos</option>}
                                        {availableUserTypes.map(t => (
                                            <option key={t.value} value={t.value}>{t.label}</option>
                                        ))}
                                    </GeistSelect>
                                </div>
                            )}
                            {carreras.length > 1 && (
                                <div className="space-y-1">
                                    <label className="text-xs font-medium text-text-dim">Carrera</label>
                                    <GeistSelect
                                        size="sm"
                                        className="w-full"
                                        placeholder="Todas las carreras"
                                        value={filterCarreraId}
                                        onChange={val => setFilterCarreraId(String(val))}
                                    >
                                        <option value="">Todas</option>
                                        {carreras.map(c => (
                                            <option key={c.idCarrera} value={c.idCarrera.toString()}>{c.carrera1}</option>
                                        ))}
                                    </GeistSelect>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Buscador y Selector 2-en-1 */}
                    <div className="space-y-1 relative" ref={containerRef}>
                        <label className="text-xs font-medium text-text-dim">
                            Buscar y seleccionar persona
                        </label>
                        <div className="relative">
                            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-dim" />
                            <input
                                type="text"
                                className="input-vercel !pl-7 !pr-8 !py-2 text-xs w-full cursor-text font-sans"
                                placeholder={searching ? "Cargando..." : "Escriba nombre o correo para buscar..."}
                                value={query}
                                onFocus={() => setIsOpen(true)}
                                onChange={e => {
                                    setQuery(e.target.value);
                                    setIsOpen(true);
                                }}
                            />
                            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                                {searching && (
                                    <Loader2 size={11} className="text-text-dim animate-spin" />
                                )}
                                <button
                                    type="button"
                                    onClick={() => setIsOpen(!isOpen)}
                                    className="text-text-dim hover:text-text-main transition-colors cursor-pointer focus:outline-none"
                                >
                                    <ChevronDown size={14} className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
                                </button>
                            </div>
                        </div>

                        {/* Dropdown flotante 2 en 1 (Fondo 100% sólido, estilo GeistSelect) */}
                        {isOpen && (
                            <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-lg p-1.5 max-h-60 overflow-y-auto z-50 space-y-0.5 animate-fade-in">
                                {searchError && (
                                    <div className="p-3 text-xs text-error text-center">{searchError}</div>
                                )}
                                {!searchError && results.length === 0 ? (
                                    <div className="p-3 text-xs text-text-dim text-center">
                                        {searching ? "Buscando..." : "No se encontraron personas con esos filtros"}
                                    </div>
                                ) : (
                                    results.map(p => {
                                        const key = personKey(p);
                                        const alreadyAdded = selected.some(s => personKey(s) === key);
                                        const selectable = canSelectPerson(p);
                                        return (
                                            <button
                                                key={key}
                                                type="button"
                                                disabled={alreadyAdded || !selectable}
                                                onClick={() => {
                                                    add(p);
                                                    setIsOpen(false);
                                                    setQuery('');
                                                }}
                                                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors ${alreadyAdded || !selectable
                                                    ? 'opacity-45 cursor-not-allowed'
                                                    : 'cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-900'
                                                    }`}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-xs font-medium text-text-main truncate">{p.nombre}</div>
                                                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono truncate">
                                                        {p.email || (p.idUsuario ? 'Correo desde cuenta DOSIER' : 'Sin correo registrado')}
                                                    </div>
                                                </div>
                                                {alreadyAdded && <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />}
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        )}
                    </div>

                    {/* Chips de personas seleccionadas */}
                    {selected.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {selected.map(p => (
                                <div
                                    key={personKey(p)}
                                    className="flex items-center gap-2 px-2.5 py-1 rounded-md border border-slate-200/90 dark:border-zinc-800 bg-surface text-xs max-w-full"
                                    title={p.email || 'Correo desde cuenta DOSIER'}
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#0070f3] shrink-0" />
                                    <span className="font-medium text-text-main truncate max-w-[130px]">{p.nombre}</span>
                                    <span className="text-[10px] text-text-dim font-mono truncate hidden sm:block max-w-[120px]">
                                        {p.email}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => remove(p)}
                                        className="text-text-dim hover:text-rose-500 transition-colors ml-0.5 cursor-pointer shrink-0"
                                    >
                                        <X size={12} />
                                    </button>
                                </div>
                            ))}
                            <button
                                type="button"
                                onClick={() => onSelected([])}
                                className="text-xs font-medium text-text-dim hover:text-error transition-colors px-1 cursor-pointer"
                            >
                                Limpiar todo
                            </button>
                        </div>
                    )}

                </div>
            )}

            {/* ── MODO GRUPOS Y SEGMENTACIÓN ── */}
            {mode === 'difusion' && (
                <EmailGroupSelector
                    scope={scope}
                    carreras={carreras}
                    periodos={periodos}
                    selectedPeople={selected}
                    selectedGroupIds={selectedGroupIds}
                    soloElegibles={soloElegibles}
                    broadcastRole={broadcastRole}
                    onBroadcastRole={onBroadcastRole}
                    selectedCarreraIds={selectedCarreraIds}
                    onSelectedCarreraIds={onSelectedCarreraIds}
                    selectedModalidadIds={selectedModalidadIds}
                    onSelectedModalidadIds={onSelectedModalidadIds}
                    selectedPeaEstado={selectedPeaEstado}
                    onSelectedPeaEstado={onSelectedPeaEstado}
                    selectedPeriodoFiltro={selectedPeriodoFiltro}
                    onSelectedPeriodoFiltro={onSelectedPeriodoFiltro}
                />
            )}
        </div>
    );
};

export default RecipientPicker;
