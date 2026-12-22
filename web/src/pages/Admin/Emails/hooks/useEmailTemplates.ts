import React, { useState } from 'react';
import { emailService } from '../../../../services/emailService';
import { useConfirm } from '../../../../api/ConfirmContext';
import type { EmailTemplate } from '../emailEngineTypes';
import { mapTemplateToCamelCase } from './useEmailEngineData';

export interface UseEmailTemplatesProps {
    templates: EmailTemplate[];
    setTemplates: React.Dispatch<React.SetStateAction<EmailTemplate[]>>;
}

export interface UseEmailTemplatesResult {
    isTemplateModalOpen: boolean;
    setIsTemplateModalOpen: (open: boolean) => void;
    editingTemplate: EmailTemplate | null;
    templateForm: {
        codigo: string;
        nombre: string;
        categoria: string;
        idCarrera: string;
        descripcion: string;
        asunto: string;
        cuerpoHtml: string;
        activo: boolean;
    };
    setTemplateForm: React.Dispatch<React.SetStateAction<{
        codigo: string;
        nombre: string;
        categoria: string;
        idCarrera: string;
        descripcion: string;
        asunto: string;
        cuerpoHtml: string;
        activo: boolean;
    }>>;
    templateError: string;
    setTemplateError: (err: string) => void;
    showTemplateHtmlEditor: boolean;
    setShowTemplateHtmlEditor: React.Dispatch<React.SetStateAction<boolean>>;
    openCreateTemplateModal: () => void;
    openEditTemplateModal: (t: EmailTemplate) => void;
    handleSaveTemplate: (e: React.FormEvent) => Promise<void>;
    handleDeleteTemplate: (id: number) => Promise<void>;
}

export const useEmailTemplates = ({ setTemplates }: UseEmailTemplatesProps): UseEmailTemplatesResult => {
    const confirm = useConfirm();

    const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(null);
    const [templateForm, setTemplateForm] = useState({
        codigo: '',
        nombre: '',
        categoria: 'GENERAL',
        idCarrera: '',
        descripcion: '',
        asunto: '',
        cuerpoHtml: '',
        activo: true
    });
    const [templateError, setTemplateError] = useState('');
    const [showTemplateHtmlEditor, setShowTemplateHtmlEditor] = useState(false);

    const openCreateTemplateModal = () => {
        setEditingTemplate(null);
        setTemplateForm({
            codigo: '',
            nombre: '',
            categoria: 'GENERAL',
            idCarrera: '',
            descripcion: '',
            asunto: '',
            cuerpoHtml: '<p style="color:#444;font-size:14px;line-height:1.6;">Mensaje principal de la plantilla curricular. El encabezado institucional SISTEMA DOSIER y el pie LOPDP se aplican automáticamente al enviar.</p>\n<p style="color:#444;font-size:14px;line-height:1.6;">Puede usar variables dinámicas como [[pea_asignatura]], [[pea_carrera]] o [[periodo_nombre]].</p>',
            activo: true
        });
        setTemplateError('');
        setShowTemplateHtmlEditor(false);
        setIsTemplateModalOpen(true);
    };

    const openEditTemplateModal = (t: EmailTemplate) => {
        setEditingTemplate(t);
        setTemplateForm({
            codigo: t.codigo,
            nombre: t.nombre,
            categoria: t.categoria || 'GENERAL',
            idCarrera: t.idCarrera ? String(t.idCarrera) : '',
            descripcion: t.descripcion || '',
            asunto: t.asunto,
            cuerpoHtml: t.cuerpoHtml,
            activo: t.activo
        });
        setTemplateError('');
        setShowTemplateHtmlEditor(false);
        setIsTemplateModalOpen(true);
    };

    const handleSaveTemplate = async (e: React.FormEvent) => {
        e.preventDefault();
        setTemplateError('');
        if (!templateForm.codigo.trim() || !templateForm.nombre.trim() || !templateForm.asunto.trim() || !templateForm.cuerpoHtml.trim()) {
            setTemplateError('Todos los campos marcados con asterisco son obligatorios.');
            return;
        }

        try {
            const parsedCarrera = templateForm.idCarrera ? Number(templateForm.idCarrera) : null;
            if (editingTemplate) {
                const payload = {
                    id_email_template: editingTemplate.idEmailTemplate,
                    uuid: editingTemplate.uuid,
                    codigo: templateForm.codigo.trim(),
                    nombre: templateForm.nombre.trim(),
                    categoria: (templateForm.categoria || 'GENERAL').trim().toUpperCase(),
                    id_carrera: parsedCarrera && parsedCarrera > 0 ? parsedCarrera : null,
                    descripcion: templateForm.descripcion.trim(),
                    asunto: templateForm.asunto.trim(),
                    cuerpo_html: templateForm.cuerpoHtml,
                    activo: templateForm.activo
                };
                const data = await emailService.updateTemplate(editingTemplate.idEmailTemplate, payload as any);
                const saved = mapTemplateToCamelCase(data);
                setTemplates(prev => prev.map(t => t.idEmailTemplate === editingTemplate.idEmailTemplate ? saved : t));
            } else {
                const payload = {
                    codigo: templateForm.codigo.trim(),
                    nombre: templateForm.nombre.trim(),
                    categoria: (templateForm.categoria || 'GENERAL').trim().toUpperCase(),
                    id_carrera: parsedCarrera && parsedCarrera > 0 ? parsedCarrera : null,
                    descripcion: templateForm.descripcion.trim(),
                    asunto: templateForm.asunto.trim(),
                    cuerpo_html: templateForm.cuerpoHtml,
                    activo: templateForm.activo
                };
                const data = await emailService.createTemplate(payload as any);
                const saved = mapTemplateToCamelCase(data);
                setTemplates(prev => [saved, ...prev]);
            }
            setIsTemplateModalOpen(false);
        } catch (err: any) {
            console.error('[DOSIER EMAIL ENGINE] Error saving template:', err);
            setTemplateError(err.response?.data || 'Error al guardar la plantilla. Asegúrese de que el código no esté duplicado.');
        }
    };

    const handleDeleteTemplate = async (id: number) => {
        if (!await confirm({
            title: "Eliminar Plantilla",
            message: "¿Está seguro de eliminar esta plantilla de correo de forma permanente?",
            confirmText: "Eliminar",
            cancelText: "Cancelar",
            variant: "destructive"
        })) return;
        try {
            await emailService.deleteTemplate(id);
            setTemplates(prev => prev.filter(t => t.idEmailTemplate !== id));
        } catch (e) {
            console.error('[DOSIER EMAIL ENGINE] Error deleting template:', e);
            alert('No se pudo eliminar la plantilla.');
        }
    };

    return {
        isTemplateModalOpen,
        setIsTemplateModalOpen,
        editingTemplate,
        templateForm,
        setTemplateForm,
        templateError,
        setTemplateError,
        showTemplateHtmlEditor,
        setShowTemplateHtmlEditor,
        openCreateTemplateModal,
        openEditTemplateModal,
        handleSaveTemplate,
        handleDeleteTemplate
    };
};
