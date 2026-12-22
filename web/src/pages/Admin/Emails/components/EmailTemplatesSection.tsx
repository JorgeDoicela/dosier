import React, { useMemo, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import type { Carrera, EmailTemplate } from '../emailEngineTypes';
import { GeistSelect } from '../../../../components/Common/GeistSelect';

export interface EmailTemplatesSectionProps {
    templates: EmailTemplate[];
    carreras?: Carrera[];
    canManageTemplates: boolean;
    canDeleteTemplates: boolean;
    openCreateTemplateModal: () => void;
    openEditTemplateModal: (t: EmailTemplate) => void;
    handleDeleteTemplate: (id: number) => Promise<void>;
}

export const EMAIL_TEMPLATE_CATEGORIES = [
    { value: 'GENERAL', label: 'General institucional' },
    { value: 'CARRERA', label: 'Por carrera' },
    { value: 'PEA_REVISION', label: 'Revisión y avales PEA' },
    { value: 'RECORDATORIO', label: 'Recordatorio y plazos' }
];

export const EmailTemplatesSection: React.FC<EmailTemplatesSectionProps> = ({
    templates,
    carreras = [],
    canManageTemplates,
    canDeleteTemplates,
    openCreateTemplateModal,
    openEditTemplateModal,
    handleDeleteTemplate
}) => {
    const [filterCategoria, setFilterCategoria] = useState('');
    const [filterCarreraId, setFilterCarreraId] = useState('');

    const filteredTemplates = useMemo(() => {
        return templates.filter(t => {
            if (filterCategoria && (t.categoria || 'GENERAL').toUpperCase() !== filterCategoria.toUpperCase()) {
                return false;
            }
            if (filterCarreraId) {
                const targetId = Number(filterCarreraId);
                if (Number(t.idCarrera || 0) !== targetId) return false;
            }
            return true;
        });
    }, [templates, filterCategoria, filterCarreraId]);

    return (
        <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="w-52">
                        <GeistSelect
                            value={filterCategoria}
                            onChange={setFilterCategoria}
                            placeholder="Todas las categorías"
                            options={[
                                { value: '', label: 'Todas las categorías' },
                                ...EMAIL_TEMPLATE_CATEGORIES
                            ]}
                        />
                    </div>
                    {carreras.length > 0 && (
                        <div className="w-60">
                            <GeistSelect
                                value={filterCarreraId}
                                onChange={setFilterCarreraId}
                                placeholder="Todas las carreras"
                                options={[
                                    { value: '', label: 'Todas las carreras' },
                                    ...carreras.map(c => ({ value: String(c.idCarrera), label: c.carrera1 }))
                                ]}
                            />
                        </div>
                    )}
                </div>

                {canManageTemplates && (
                    <button
                        onClick={openCreateTemplateModal}
                        className="btn-vercel-primary text-xs !py-2 flex items-center gap-2 cursor-pointer self-start sm:self-auto"
                    >
                        <Plus size={14} /> Nueva plantilla
                    </button>
                )}
            </div>

            <div className="bento-card static overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[860px]">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-border-thin">
                                <th className="p-4 font-bold tracking-widest text-[11px] font-mono text-text-dim uppercase w-1/4">Nombre / Código</th>
                                <th className="p-4 font-bold tracking-widest text-[11px] font-mono text-text-dim uppercase w-44">Categoría / Carrera</th>
                                <th className="p-4 font-bold tracking-widest text-[11px] font-mono text-text-dim uppercase w-1/4">Descripción</th>
                                <th className="p-4 font-bold tracking-widest text-[11px] font-mono text-text-dim uppercase w-1/5">Asunto</th>
                                <th className="p-4 font-bold tracking-widest text-[11px] font-mono text-text-dim uppercase w-24">Estado</th>
                                <th className="p-4 font-bold tracking-widest text-[11px] font-mono text-text-dim uppercase text-right w-24">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-thin">
                            {filteredTemplates.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="p-12 text-center text-text-dim text-xs">
                                        No se encontraron plantillas para el filtro seleccionado.
                                    </td>
                                </tr>
                            ) : (
                                filteredTemplates.map(t => (
                                    <tr key={t.idEmailTemplate} className="hover:bg-surface/20 transition-all">
                                        <td className="p-4">
                                            <div className="font-bold text-text-main text-xs">{t.nombre}</div>
                                            <div className="text-[11px] font-mono text-brand mt-0.5">{t.codigo}</div>
                                        </td>
                                        <td className="p-4 text-xs">
                                            <div className="font-medium text-text-main">
                                                {EMAIL_TEMPLATE_CATEGORIES.find(c => c.value === (t.categoria || 'GENERAL'))?.label || t.categoria || 'General'}
                                            </div>
                                            {t.nombreCarrera && (
                                                <div className="text-[11px] text-text-dim mt-0.5">{t.nombreCarrera}</div>
                                            )}
                                        </td>
                                        <td className="p-4 text-xs text-text-dim leading-relaxed">
                                            {t.descripcion || '—'}
                                        </td>
                                        <td className="p-4 text-xs font-mono text-text-main truncate max-w-xs" title={t.asunto}>
                                            {t.asunto}
                                        </td>
                                        <td className="p-4">
                                            {t.activo ? (
                                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    Activa
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                                                    Inactiva
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4 text-right">
                                            {canManageTemplates ? (
                                                <div className="flex justify-end gap-1.5">
                                                    <button
                                                        onClick={() => openEditTemplateModal(t)}
                                                        className="p-1.5 rounded-lg border border-border-thin text-text-dim hover:text-text-main hover:bg-surface-hover/50 transition-all cursor-pointer"
                                                        title="Editar Plantilla"
                                                    >
                                                        <Edit2 size={13} />
                                                    </button>
                                                    {canDeleteTemplates && (
                                                        <button
                                                            onClick={() => handleDeleteTemplate(t.idEmailTemplate)}
                                                            className="p-1.5 rounded-lg border border-border-thin text-text-dim hover:text-error hover:bg-error-subtle transition-all cursor-pointer"
                                                            title="Eliminar Plantilla"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-xs text-text-dim">Solo lectura</span>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default EmailTemplatesSection;
