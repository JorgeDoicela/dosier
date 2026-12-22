import React from 'react';
import { Settings, Palette, Plus, Trash2, Tag } from 'lucide-react';
import { type DocumentBlock, type DocumentTemplateDto, BLOCK_METADATA } from '../types';
import { ColorPickerField } from './properties/SharedColorPicker';
import { RichTextEditor } from './properties/RichTextEditor';
import { MultiSectionTableProperties } from './properties/MultiSectionTableProperties';
import { SignaturesProperties } from './properties/SignaturesProperties';
import { TwoColumnProperties } from './properties/TwoColumnProperties';
import { GanttProperties } from './properties/GanttProperties';
import { ProjectGeneralProperties } from './properties/ProjectGeneralProperties';
import { ProjectTechnicalProperties } from './properties/ProjectTechnicalProperties';
import { ImpactsProperties } from './properties/ImpactsProperties';
import { PeaGeneralProperties } from './properties/PeaGeneralProperties';
import { PeaObjectiveProperties } from './properties/PeaObjectiveProperties';
import { PeaPrerequisitesProperties } from './properties/PeaPrerequisitesProperties';
import { PeaCareerOutcomesProperties } from './properties/PeaCareerOutcomesProperties';
import { PeaSubjectOutcomesProperties } from './properties/PeaSubjectOutcomesProperties';
import { PeaCharacterizationProperties } from './properties/PeaCharacterizationProperties';
import { PeaCompetenciesProperties } from './properties/PeaCompetenciesProperties';
import { PeaContentsProperties } from './properties/PeaContentsProperties';
import { PeaMethodologyProperties } from './properties/PeaMethodologyProperties';
import { PeaResourcesProperties } from './properties/PeaResourcesProperties';
import { PeaEvaluationProperties } from './properties/PeaEvaluationProperties';
import { PeaBibliographyProperties } from './properties/PeaBibliographyProperties';
import { PeaSignaturesProperties } from './properties/PeaSignaturesProperties';
import { PlanAnaliticoProperties } from './properties/PlanAnaliticoProperties';
import { ThemeEditorTab } from './ThemeEditorTab';
import { CoverProperties } from './properties/CoverProperties';
import { TemplateFormatProperties } from './properties/TemplateFormatProperties';

interface BlockPropertiesProps {
    selectedTemplate?: DocumentTemplateDto | null;
    activeBlock: DocumentBlock | undefined;
    onUpdateConfig: (blockId: string, key: string, value: any) => void;
    onCellChange: (blockId: string, rowIndex: number, cellIndex: number, val: string) => void;
    onAddRow: (blockId: string) => void;
    onRemoveRow: (blockId: string, rowIndex: number) => void;
    themeConfigJson: string | null | undefined;
    onUpdateThemeConfig: (newThemeJson: string) => void;
    headerCollapsed?: boolean;
    onUpdateFilenamePattern?: (pattern: string) => Promise<void>;
}

const LabeledField: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-text-dim block">{label}</label>
        {children}
    </div>
);

const inputCls = "w-full text-xs bg-surface border border-border-thin rounded-md p-2 text-text-main focus:bg-surface focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15 transition-all focus:outline-none";
const selectCls = "w-full text-xs bg-surface border border-border-thin rounded-md p-2 text-text-main focus:bg-surface focus:border-[#0070f3] focus:ring-2 focus:ring-[#0070f3]/15 transition-all focus:outline-none";

export const BlockProperties: React.FC<BlockPropertiesProps> = ({
    selectedTemplate,
    activeBlock,
    onUpdateConfig,
    onCellChange,
    onAddRow,
    onRemoveRow,
    themeConfigJson,
    onUpdateThemeConfig,
    headerCollapsed,
    onUpdateFilenamePattern,
}) => {
    const [activeTab, setActiveTab] = React.useState<'properties' | 'format' | 'theme'>('properties');

    // Cambiar automáticamente a la pestaña de propiedades al seleccionar un bloque
    React.useEffect(() => {
        if (activeBlock) {
            setActiveTab('properties');
        }
    }, [activeBlock?.id]);

    return (
        <div className="w-96 border border-border-thin rounded-md bg-surface flex flex-col overflow-hidden shrink-0 h-full">
            {/* Cabecera con Pestañas */}
            <div className="border-b border-border-thin bg-surface shrink-0 select-none">
                <nav className="-mb-px flex items-center h-11" aria-label="Ajustes de bloque">
                    <button
                        type="button"
                        onClick={() => setActiveTab('properties')}
                        className={`h-full text-center text-xs transition-colors flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${headerCollapsed ? 'px-4' : 'flex-1'} ${
                            activeTab === 'properties'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Propiedades</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('format')}
                        className={`h-full text-center text-xs transition-colors flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${headerCollapsed ? 'px-4' : 'flex-1'} ${
                            activeTab === 'format'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <Tag className="w-3.5 h-3.5" />
                        <span>Nomenclatura</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('theme')}
                        className={`h-full text-center text-xs transition-colors flex items-center justify-center gap-1.5 border-b-2 cursor-pointer ${headerCollapsed ? 'px-4' : 'flex-1'} ${
                            activeTab === 'theme'
                                ? 'border-[#0070f3] text-[#0070f3] dark:text-blue-400 dark:border-blue-400 font-semibold'
                                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium'
                        }`}
                    >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Estilos</span>
                    </button>

                    {headerCollapsed && <div className="w-12 border-b-2 border-transparent" />}
                </nav>
            </div>

            {/* CUERPO DEL PANEL: PESTAÑA NOMENCLATURA DEL FORMATO */}
            {activeTab === 'format' && selectedTemplate && onUpdateFilenamePattern && (
                <TemplateFormatProperties
                    template={selectedTemplate}
                    onSavePattern={onUpdateFilenamePattern}
                />
            )}

            {/* CUERPO DEL PANEL: PESTAÑA ESTILOS */}
            {activeTab === 'theme' && (
                <ThemeEditorTab
                    themeConfigJson={themeConfigJson}
                    onUpdateThemeConfig={onUpdateThemeConfig}
                    activeBlockId={activeBlock?.id}
                    activeBlockType={activeBlock?.type}
                    onUpdateConfig={onUpdateConfig}
                />
            )}

            {/* CUERPO DEL PANEL: PESTAÑA PROPIEDADES */}
            {activeTab === 'properties' && (
                <div className="flex-1 overflow-y-auto flex flex-col min-h-0">
                    {!selectedTemplate ? (
                        <div className="flex flex-col items-center justify-start pt-[220px] flex-1 p-6 text-center select-none bg-surface-hover/5">
                            <Settings className="w-10 h-10 text-text-dim/30 mb-3" />
                            <h4 className="text-xs font-semibold text-slate-800 dark:text-zinc-200">Sin formato seleccionado</h4>
                            <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs mt-1.5 leading-relaxed">
                                Selecciona un documento del catálogo lateral para editar sus bloques y propiedades.
                            </p>
                        </div>
                    ) : !activeBlock ? (
                        <div className="flex flex-col items-center justify-start pt-[120px] flex-1 p-6 text-center select-none bg-surface-hover/5">
                            <Settings className="w-10 h-10 text-text-dim/30 mb-3" />
                            <h4 className="text-xs font-semibold text-slate-800 dark:text-zinc-200">Configuración del Formato</h4>
                            <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs mt-1.5 leading-relaxed">
                                Haz clic sobre cualquier bloque en el lienzo para configurar sus propiedades específicas, o personaliza el nombre de salida en la pestaña <strong>Nomenclatura</strong>.
                            </p>
                            {onUpdateFilenamePattern && (
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('format')}
                                    className="mt-4 flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0070f3] hover:bg-blue-600 text-white text-xs font-medium transition-colors cursor-pointer shadow-sm"
                                >
                                    <Tag className="w-3.5 h-3.5" strokeWidth={1.5} />
                                    <span>Configurar Nomenclatura Oficial</span>
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="flex-1 p-4 space-y-5">
                            {(() => {
                                const meta = BLOCK_METADATA[activeBlock.type];
                                const displayTitle = activeBlock.config?.title || activeBlock.title || meta?.defaultTitle || 'Configuración del Bloque';

                                return (
                                    <div className="pb-3 border-b border-border-thin">
                                        <h4 className="font-bold text-xs text-text-main leading-snug">
                                            {displayTitle}
                                        </h4>
                                    </div>
                                );
                            })()}

                            {activeBlock.type === 'cover' && (
                                <CoverProperties
                                    activeBlock={activeBlock}
                                    onUpdateConfig={onUpdateConfig}
                                    inputCls={inputCls}
                                    selectCls={selectCls}
                                />
                            )}

                            {/* ── TÍTULO ──────────────────────────────────────────────────── */}
                            {activeBlock.type === 'title' && (
                                <div className="space-y-4 border-t border-border-thin/20 pt-4">
                                    <LabeledField label="Texto del Título">
                                        <input type="text" className={inputCls}
                                            value={activeBlock.config.text || ''}
                                            onChange={e => onUpdateConfig(activeBlock.id, 'text', e.target.value)}
                                            placeholder="Ej: 1. IDENTIFICACIÓN DEL PROYECTO" />
                                    </LabeledField>
                                    <LabeledField label="Tamaño de Fuente">
                                        <select className={selectCls}
                                            value={activeBlock.config.fontSize || 'H2'}
                                            onChange={e => onUpdateConfig(activeBlock.id, 'fontSize', e.target.value)}>
                                            <option value="H1">Título H1 (Grande con Línea)</option>
                                            <option value="H2">Título H2 (Barra de Sección con Fondo)</option>
                                            <option value="H3">Título H3 (Mediano de Subsección)</option>
                                        </select>
                                    </LabeledField>
                                    <LabeledField label="Alineación del Texto">
                                        <select className={selectCls}
                                            value={activeBlock.config.alignment || 'left'}
                                            onChange={e => onUpdateConfig(activeBlock.id, 'alignment', e.target.value)}>
                                            <option value="left">Izquierda</option>
                                            <option value="center">Centrado</option>
                                            <option value="right">Derecha</option>
                                        </select>
                                    </LabeledField>
                                </div>
                            )}

                            {/* ── TEXTO ENRIQUECIDO ────────────────────────────────────────── */}
                            {activeBlock.type === 'rich_text' && (
                                <div className="space-y-4 border-t border-border-thin/20 pt-4">
                                    <div className="p-3 bg-surface-hover/30 border border-border-thin rounded-xl space-y-3">
                                        <h5 className="text-xs font-semibold text-text-main flex items-center gap-1.5">
                                            Comportamiento en Workspace
                                        </h5>
                                        <div className="flex items-center justify-between">
                                            <div className="flex-1 pr-2">
                                                <label className="text-[10px] font-bold text-text-main block">¿Editable en Workspace?</label>
                                                <span className="text-[8.5px] text-text-dim block mt-0.5 leading-tight">
                                                    Habilita pestaña de redacción colaborativa. Si se desactiva, será puramente estático (ej: instrucciones).
                                                </span>
                                            </div>
                                            <input
                                                type="checkbox"
                                                checked={activeBlock.config.isEditableWorkspace !== false}
                                                onChange={e => onUpdateConfig(activeBlock.id, 'isEditableWorkspace', e.target.checked)}
                                                className="w-4 h-4 text-text-main accent-text-main bg-surface border-border-thin rounded focus:ring-text-main cursor-pointer"
                                            />
                                        </div>

                                        {activeBlock.config.isEditableWorkspace !== false && (
                                            <div className="border-t border-border-thin/15 pt-2.5 space-y-1.5">
                                                <label className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 uppercase tracking-wider block">
                                                    Herramientas del Editor
                                                </label>
                                                <select
                                                    className={selectCls}
                                                    value={activeBlock.config.toolbarMode || 'apa_full'}
                                                    onChange={e => onUpdateConfig(activeBlock.id, 'toolbarMode', e.target.value)}
                                                >
                                                    <option value="apa_full">Completo APA 7 (Niveles, Tablas, Figuras, Citas y Refs)</option>
                                                    <option value="standard">Redacción Estándar (Formato, Listas y Citas en Bloque)</option>
                                                    <option value="compact">Compacto / Texto Directo (Solo Negrita, Cursiva y Listas)</option>
                                                </select>
                                                <span className="text-[8px] text-text-dim block leading-tight">
                                                    {activeBlock.config.toolbarMode === 'compact'
                                                        ? 'Solo herramientas esenciales de redacción para textos cortos o justificaciones.'
                                                        : activeBlock.config.toolbarMode === 'standard'
                                                            ? 'Formato enriquecido y listas sin componentes complejos de tablas o citas.'
                                                            : 'Suite académica completa: Niveles APA, tablas con numeración, figuras, citas y referencias.'}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-[9px] text-text-dim leading-relaxed">
                                        Editor con soporte de <strong>negritas</strong>, <em>cursiva</em>, listas, alineación y <u>tablas internas</u>.
                                        Inserta variables dinámicas con los botones de abajo.
                                    </p>
                                    <RichTextEditor
                                        block={activeBlock}
                                        fieldKey="html"
                                        onUpdateConfig={onUpdateConfig}
                                    />
                                </div>
                            )}

                            {/* ── TABLA AVANZADA ──────────────────────────────────────────── */}
                            {activeBlock.type === 'advanced_table' && (
                                <div className="space-y-4 border-t border-border-thin/20 pt-4">
                                    <div className="p-3 bg-surface-hover/30 border border-border-thin rounded-xl space-y-3">
                                        <h5 className="text-xs font-semibold text-text-main flex items-center gap-1.5">
                                            Comportamiento en Workspace
                                        </h5>
                                        <div className="flex items-center justify-between">
                                            <div className="flex-1 pr-2">
                                                <label className="text-[10px] font-bold text-text-main block">¿Editable en Workspace?</label>
                                                <span className="text-[8.5px] text-text-dim block mt-0.5 leading-tight">
                                                    Habilita pestaña interactiva en el Workspace del investigador.
                                                </span>
                                            </div>
                                            <input
                                                type="checkbox"
                                                checked={activeBlock.config.isEditableWorkspace !== false}
                                                onChange={e => onUpdateConfig(activeBlock.id, 'isEditableWorkspace', e.target.checked)}
                                                className="w-4 h-4 text-text-main accent-text-main bg-surface border-border-thin rounded focus:ring-text-main cursor-pointer"
                                            />
                                        </div>
                                        {activeBlock.config.isEditableWorkspace !== false && (
                                            <div className="flex items-center justify-between border-t border-border-thin/10 pt-2.5">
                                                <div className="flex-1 pr-2">
                                                    <label className="text-[10px] font-bold text-text-main block">Permitir Filas Dinámicas</label>
                                                    <span className="text-[8.5px] text-text-dim block mt-0.5 leading-tight">
                                                        Permite a los investigadores añadir/eliminar filas en tiempo real.
                                                    </span>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    checked={activeBlock.config.allowDynamicRows || false}
                                                    onChange={e => onUpdateConfig(activeBlock.id, 'allowDynamicRows', e.target.checked)}
                                                    className="w-4 h-4 text-text-main accent-text-main bg-surface border-border-thin rounded focus:ring-text-main cursor-pointer"
                                                />
                                            </div>
                                        )}
                                    </div>
                                    <ColorPickerField
                                        label="Color de Encabezado"
                                        value={activeBlock.config.headerStyle || '#1e2a4a'}
                                        onChange={v => onUpdateConfig(activeBlock.id, 'headerStyle', v)}
                                    />

                                    {/* Encabezados de columna */}
                                    <div className="space-y-1.5">
                                        <div className="flex justify-between items-center">
                                            <label className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                                                Encabezados ({activeBlock.config.headers?.length ?? 0} cols)
                                            </label>
                                            <button
                                                onClick={() => {
                                                    const h = [...(activeBlock.config.headers ?? []), `Col ${(activeBlock.config.headers?.length ?? 0) + 1}`];
                                                    const w = Array(h.length).fill(`${Math.floor(100 / h.length)}%`);
                                                    const r = (activeBlock.config.rows ?? []).map((row: any) => {
                                                        const cells = Array.isArray(row) ? [...row] : [...(row?.cells || [])];
                                                        return Array.isArray(row) ? [...cells, ''] : { ...row, cells: [...cells, ''] };
                                                    });
                                                    onUpdateConfig(activeBlock.id, 'headers', h);
                                                    onUpdateConfig(activeBlock.id, 'colWidths', w);
                                                    onUpdateConfig(activeBlock.id, 'rows', r);
                                                }}
                                                className="flex items-center gap-1 px-2 py-1 border border-border-thin rounded-md text-[9px] font-semibold text-text-main bg-surface hover:bg-surface-hover transition-colors cursor-pointer"
                                            >
                                                <Plus className="w-3 h-3" /> Col
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {(activeBlock.config.headers ?? []).map((h, hIdx) => (
                                                <div key={hIdx} className="flex items-center gap-1 flex-1 min-w-0 bg-surface border border-border-thin/25 rounded-lg px-2 py-1">
                                                    <input
                                                        value={h}
                                                        onChange={e => {
                                                            const next = [...(activeBlock.config.headers ?? [])];
                                                            next[hIdx] = e.target.value;
                                                            onUpdateConfig(activeBlock.id, 'headers', next);
                                                        }}
                                                        className="flex-1 min-w-0 bg-transparent text-[10px] text-text-main focus:outline-none"
                                                        placeholder={`Col ${hIdx + 1}`}
                                                    />
                                                    {(activeBlock.config.headers?.length ?? 0) > 1 && (
                                                        <button
                                                            onClick={() => {
                                                                const h = (activeBlock.config.headers ?? []).filter((_, i) => i !== hIdx);
                                                                const w = Array(h.length).fill(`${Math.floor(100 / h.length)}%`);
                                                                const r = (activeBlock.config.rows ?? []).map((row: any) => {
                                                                    const cells = (Array.isArray(row) ? row : (row?.cells || [])).filter((_: any, i: number) => i !== hIdx);
                                                                    return Array.isArray(row) ? cells : { ...row, cells };
                                                                });
                                                                onUpdateConfig(activeBlock.id, 'headers', h);
                                                                onUpdateConfig(activeBlock.id, 'colWidths', w);
                                                                onUpdateConfig(activeBlock.id, 'rows', r);
                                                            }}
                                                            className="text-text-dim hover:text-error transition-colors"
                                                        >
                                                            <Trash2 className="w-2.5 h-2.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Filas */}
                                    <div>
                                        <div className="flex justify-between items-center mb-2">
                                            <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                                                Filas ({activeBlock.config.rows?.length ?? 0})
                                            </span>
                                            <button
                                                onClick={() => onAddRow(activeBlock.id)}
                                                className="flex items-center gap-1 px-2 py-1 border border-border-thin rounded-md text-[9px] font-semibold text-text-main bg-surface hover:bg-surface-hover transition-colors cursor-pointer"
                                            >
                                                <Plus className="w-3 h-3" /> Añadir Fila
                                            </button>
                                        </div>
                                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                            {activeBlock.config.rows?.map((row: any, rIdx: number) => {
                                                const cells: string[] = Array.isArray(row) ? row : (row?.cells || []);
                                                return (
                                                    <div key={rIdx} className="flex gap-1 items-center group/row">
                                                        {cells.map((cell: string, cIdx: number) => (
                                                            <input
                                                                key={cIdx}
                                                                value={cell}
                                                                onChange={e => onCellChange(activeBlock.id, rIdx, cIdx, e.target.value)}
                                                                className="flex-1 min-w-0 text-[10px] bg-surface border border-border-thin rounded-md px-1.5 py-1 text-text-main focus:outline-none"
                                                                placeholder={`Celda ${cIdx + 1}`}
                                                            />
                                                        ))}
                                                        <button
                                                            onClick={() => onRemoveRow(activeBlock.id, rIdx)}
                                                            className="p-1 rounded hover:bg-error/10 text-text-dim hover:text-error opacity-0 group-hover/row:opacity-100 transition-all"
                                                        >
                                                            <Trash2 className="w-2.5 h-2.5" />
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* ── TABLA MULTI-SECCIÓN ─────────────────────────────────────── */}
                            {activeBlock.type === 'multi_section_table' && (
                                <MultiSectionTableProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── DOS COLUMNAS ────────────────────────────────────────────── */}
                            {activeBlock.type === 'two_column' && (
                                <TwoColumnProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── SALTO DE PÁGINA ─────────────────────────────────────────── */}
                            {activeBlock.type === 'page_break' && (
                                <div className="border-t border-border-thin/20 pt-4">
                                    <div className="p-3 rounded-lg bg-surface-hover/40 border border-border-thin/20 text-center">
                                        <p className="text-xs font-semibold text-text-dim">Salto de Página</p>
                                        <p className="text-[10px] text-text-dim/60 mt-1 leading-relaxed">
                                            Inserta un corte de página en el PDF. El contenido posterior al corte comenzará en una página nueva.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* ── GANTT ───────────────────────────────────────────────────── */}
                            {activeBlock.type === 'gantt' && (
                                <GanttProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── TABLA DE INVESTIGADORES ─────────────────────────────────── */}
                            {/* ── EQUIPO DE INVESTIGADORES ────────────────────────────────── */}
                            {activeBlock.type === 'researchers_table' && (
                                <div className="space-y-3 border-t border-border-thin/20 pt-4">
                                    {[
                                        { key: 'mostrarCedula', label: 'Mostrar Cédula de Identidad', desc: 'Añade la cédula en la segunda columna.' },
                                        { key: 'mostrarEmail', label: 'Mostrar Email Institucional', desc: 'Muestra el email del investigador.' },
                                        { key: 'mostrarTelefono', label: 'Mostrar Teléfono de Contacto', desc: 'Muestra el número de contacto.' },
                                        { key: 'mostrarNivelAcademico', label: 'Mostrar Nivel Académico', desc: 'Título más alto registrado en Senescyt.' },
                                        { key: 'mostrarHoras', label: 'Mostrar Carga Horaria', desc: 'Horas semanales asignadas al proyecto.' },
                                    ].map(({ key, label, desc }) => (
                                        <div key={key} className="flex items-center justify-between border-b border-border-thin/10 pb-3 last:border-0 last:pb-0">
                                            <div>
                                                <label className="text-xs font-semibold text-text-main block">{label}</label>
                                                <span className="text-[9px] text-text-dim block mt-0.5 leading-tight">{desc}</span>
                                            </div>
                                            <input
                                                type="checkbox"
                                                checked={(activeBlock.config as any)[key] || false}
                                                onChange={e => onUpdateConfig(activeBlock.id, key, e.target.checked)}
                                                className="w-4 h-4 text-text-main accent-text-main bg-surface border-border-thin rounded focus:ring-text-main"
                                            />
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* ── FIRMAS ──────────────────────────────────────────────────── */}
                            {activeBlock.type === 'signatures' && (
                                <SignaturesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── FICHA DE IDENTIFICACIÓN ─────────────────────────────────── */}
                            {activeBlock.type === 'project_general_section' && (
                                <ProjectGeneralProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── PLAN TÉCNICO ────────────────────────────────────────────── */}
                            {activeBlock.type === 'project_technical_section' && (
                                <ProjectTechnicalProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── MATRIZ DE IMPACTO ───────────────────────────────────────── */}
                            {activeBlock.type === 'impacts' && (
                                <ImpactsProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── METADATOS PEA OFICIAL (SECCIONES A a K) ────────────────── */}
                            {activeBlock.type === 'pea_general_section' && (
                                <PeaGeneralProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_objective_section' && (
                                <PeaObjectiveProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_prerequisites_section' && (
                                <PeaPrerequisitesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_career_outcomes_section' && (
                                <PeaCareerOutcomesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_subject_outcomes_section' && (
                                <PeaSubjectOutcomesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_characterization_section' && (
                                <PeaCharacterizationProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_competencies_rda_section' && (
                                <PeaCompetenciesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_contents_section' && (
                                <PeaContentsProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_methodology_section' && (
                                <PeaMethodologyProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_resources_section' && (
                                <PeaResourcesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_evaluation_section' && (
                                <PeaEvaluationProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_bibliography_section' && (
                                <PeaBibliographyProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                            {activeBlock.type === 'pea_signatures_section' && (
                                <PeaSignaturesProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}

                            {/* ── METADATOS PLAN ANALÍTICO 2026 (SECCIONES 1 a 7) ───────── */}
                            {activeBlock.type.startsWith('plan_analitico_') && (
                                <PlanAnaliticoProperties block={activeBlock} onUpdateConfig={onUpdateConfig} />
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
