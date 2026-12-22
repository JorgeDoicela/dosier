import React from 'react';
import {
    CheckCircle2, Layers, Shield, AlertTriangle, X
} from 'lucide-react';
import type { UseEmailComposerResult } from '../hooks/useEmailComposer';
import type { Carrera, PeaContextItem, PeriodoAcademicoItem, EmailTemplate, EmailEngineScope } from '../emailEngineTypes';
import RecipientPicker from './RecipientPicker';
import { getTokenLabel } from '../emailEngineConfig';
import { GeistSelect } from '../../../../components/Common/GeistSelect';
import { PeriodoSelect } from '../../../../components/Common/PeriodoSelect';
import { ENABLE_P12_ELECTRONIC_SIGNATURE } from '../../../../config/featureFlags';

export interface EmailComposerSectionProps {
    composer: UseEmailComposerResult;
    scope: EmailEngineScope;
    templates: EmailTemplate[];
    carreras: Carrera[];
    peas: PeaContextItem[];
    periodos: PeriodoAcademicoItem[];
}

export const EmailComposerSection: React.FC<EmailComposerSectionProps> = ({
    composer,
    scope,
    templates,
    carreras,
    peas,
    periodos
}) => {
    const {
        selectedTemplateId,
        handleTemplateChange,
        selectedTemplate,
        selectedPeople,
        setSelectedPeople,
        selectedGroupIds,
        setSelectedGroupIds,
        soloElegibles,
        setSoloElegibles,
        selectedRole,
        setSelectedRole,
        selectedCarreraId,
        setSelectedCarreraId,
        selectedCarreraIds,
        setSelectedCarreraIds,
        selectedModalidadIds,
        setSelectedModalidadIds,
        selectedPeaEstado,
        setSelectedPeaEstado,
        selectedPeriodoFiltro,
        setSelectedPeriodoFiltro,
        contextType,
        setContextType,
        selectedEntityUuid,
        setSelectedEntityUuid,
        subjectVariantId,
        handleSubjectVariantChange,
        subjectVariants,
        customSubject,
        setCustomSubject,
        additionalMessage,
        setAdditionalMessage,
        userFacingTokens,
        tokenValues,
        handleTokenValChange,
        systemAttachments,
        setSystemAttachments,
        signatureFile,
        setSignatureFile,
        signaturePassword,
        setSignaturePassword,
        attachments,
        handleFileChange,
        removeAttachment,
        sendResult,
        sending,
        handleSendEmail
    } = composer;

    return (
        <div className="bento-card static p-6 space-y-6">
            <h3 className="text-base font-semibold text-text-main">
                Asistente de envío
            </h3>

            <form onSubmit={handleSendEmail} className="space-y-6">
                {/* 1. Tipo de comunicación */}
                <div className="space-y-2">
                    <label className="block text-xs font-semibold text-text-main">
                        1. Tipo de comunicación <span className="text-rose-500">*</span>
                    </label>
                    <GeistSelect
                        size="md"
                        placeholder="Seleccione qué desea notificar..."
                        value={selectedTemplateId}
                        onChange={val => handleTemplateChange(String(val))}
                    >
                        <option value="">— Ninguno / Seleccione qué desea notificar —</option>
                        {templates.filter(t => t.activo).map(t => (
                            <option key={t.idEmailTemplate} value={t.idEmailTemplate.toString()}>
                                {t.nombre}
                            </option>
                        ))}
                    </GeistSelect>
                </div>

                {/* 2. Selector de destinatarios y grupos */}
                <div className="space-y-2">
                    <span className="block text-xs font-semibold text-text-main">
                        2. Destinatarios <span className="text-rose-500">*</span>
                    </span>
                    <RecipientPicker
                        scope={scope}
                        carreras={carreras}
                        periodos={periodos}
                        selected={selectedPeople}
                        onSelected={setSelectedPeople}
                        selectedGroupIds={selectedGroupIds}
                        onSelectedGroupIds={setSelectedGroupIds}
                        soloElegibles={soloElegibles}
                        onSoloElegibles={setSoloElegibles}
                        broadcastRole={selectedRole}
                        onBroadcastRole={setSelectedRole}
                        broadcastCarreraId={selectedCarreraId}
                        onBroadcastCarreraId={setSelectedCarreraId}
                        selectedCarreraIds={selectedCarreraIds}
                        onSelectedCarreraIds={setSelectedCarreraIds}
                        selectedModalidadIds={selectedModalidadIds}
                        onSelectedModalidadIds={setSelectedModalidadIds}
                        selectedPeaEstado={selectedPeaEstado}
                        onSelectedPeaEstado={setSelectedPeaEstado}
                        selectedPeriodoFiltro={selectedPeriodoFiltro}
                        onSelectedPeriodoFiltro={setSelectedPeriodoFiltro}
                    />
                </div>

                {/* 3. Contexto académico opcional */}
                <div className="space-y-2.5">
                    <span className="block text-xs font-semibold text-text-main">
                        3. Vincular a un PEA o período (opcional)
                    </span>
                    <div className={`grid grid-cols-1 ${contextType ? 'md:grid-cols-2' : ''} gap-3`}>
                        <GeistSelect
                            size="sm"
                            placeholder="Sin vincular"
                            value={contextType}
                            onChange={val => {
                                setContextType(String(val));
                                setSelectedEntityUuid('');
                            }}
                        >
                            <option value="">Sin vincular</option>
                            <option value="PEA">PEA de asignatura</option>
                            <option value="Periodo">Período académico</option>
                        </GeistSelect>

                        {contextType === 'PEA' && (
                            <GeistSelect
                                size="sm"
                                placeholder="Seleccione un PEA..."
                                value={selectedEntityUuid}
                                onChange={val => setSelectedEntityUuid(String(val))}
                            >
                                <option value="">— Ningún PEA seleccionado —</option>
                                {peas.map(p => (
                                    <option key={p.uuid} value={p.uuid}>
                                        {p.codigoAsignatura ? `[${p.codigoAsignatura}] ` : ''}{p.nombreAsignatura}{p.carrera ? ` — ${p.carrera}` : ''}
                                    </option>
                                ))}
                            </GeistSelect>
                        )}
                        {contextType === 'Periodo' && (
                            <PeriodoSelect
                                size="sm"
                                includeAllOption
                                allOptionLabel="— Ningún período seleccionado —"
                                showCode
                                placeholder="Seleccione un período..."
                                value={selectedEntityUuid}
                                periodos={periodos.map(per => ({
                                    id_periodo: per.idPeriodo,
                                    detalle: per.detalle,
                                    es_activo: Boolean(per.activo)
                                }))}
                                onChange={val => setSelectedEntityUuid(val)}
                            />
                        )}
                    </div>
                </div>

                {/* Asunto — visible solo cuando hay plantilla seleccionada */}
                {selectedTemplate && (
                    <div className="space-y-2">
                        <label className="block text-xs font-semibold text-text-main">
                            Asunto del correo
                        </label>
                        <GeistSelect
                            size="md"
                            placeholder="Seleccione un asunto..."
                            value={subjectVariants.some(v => v.id === subjectVariantId) || subjectVariantId === 'personalizado' ? subjectVariantId : ''}
                            onChange={val => handleSubjectVariantChange(String(val))}
                        >
                            {subjectVariants.map(v => (
                                <option key={v.id} value={v.id}>{v.label}</option>
                            ))}
                            <option value="personalizado">Escribir asunto personalizado…</option>
                        </GeistSelect>
                        {subjectVariantId === 'personalizado' && (
                            <input
                                type="text"
                                className="input-vercel text-sm"
                                value={customSubject}
                                onChange={e => setCustomSubject(e.target.value)}
                                placeholder="Ej: DOSIER — Comunicado institucional"
                            />
                        )}
                    </div>
                )}

                {/* 4. Nota adicional en texto plano */}
                <div className="space-y-2">
                    <label className="block text-xs font-semibold text-text-main">
                        4. Nota adicional (opcional)
                    </label>
                    <textarea
                        rows={3}
                        className="input-vercel text-sm leading-relaxed"
                        value={additionalMessage}
                        onChange={e => setAdditionalMessage(e.target.value)}
                        placeholder="Escribe un comentario breve que se agregará al mensaje institucional."
                    />
                </div>

                {/* Campos editables con etiquetas en español */}
                {userFacingTokens.length > 0 && (
                    <div className="space-y-4 p-4 bg-surface border border-slate-200/90 dark:border-zinc-800 rounded-lg">
                        <div className="flex items-center gap-2">
                            <Layers size={14} className="text-brand" />
                            <h5 className="text-[10px] font-bold text-text-main uppercase tracking-wider">
                                Variables del Mensaje ({userFacingTokens.length})
                            </h5>
                        </div>
                        <p className="text-[9px] text-text-dim leading-relaxed">
                            Revise o complete estos campos. Si vinculó un PEA o un período académico arriba, se completarán automáticamente.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {userFacingTokens.map(tok => {
                                const meta = { label: getTokenLabel(tok) };
                                const filled = Boolean(tokenValues[tok]?.trim());
                                return (
                                    <div key={tok} className="space-y-1">
                                        <span className="text-[10px] font-bold text-text-main flex items-center gap-1">
                                            {meta.label}
                                            {filled && contextType && (
                                                <span className="text-[8px] text-success font-normal">✓ auto</span>
                                            )}
                                        </span>
                                        <input
                                            type="text"
                                            className="input-vercel !py-1.5 text-xs bg-bg-deep border-border-thin focus:border-brand font-sans"
                                            value={tokenValues[tok] || ''}
                                            onChange={e => handleTokenValChange(tok, e.target.value)}
                                            placeholder={`Ingrese ${meta.label.toLowerCase()}`}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* 5. Adjuntos */}
                <div className="space-y-3">
                    <span className="block text-xs font-semibold text-text-main">
                        5. Documentos adjuntos (opcional)
                    </span>

                    {contextType === 'PEA' && Boolean(selectedEntityUuid) && (
                        <div className="flex items-center gap-2.5">
                            <input
                                type="checkbox"
                                id="sys-pea-oficial"
                                checked={systemAttachments['PEA_OFICIAL']}
                                onChange={e => setSystemAttachments(prev => ({ ...prev, 'PEA_OFICIAL': e.target.checked }))}
                                className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-[#0070f3] shrink-0 cursor-pointer"
                            />
                            <label htmlFor="sys-pea-oficial" className="text-xs font-medium text-text-main select-none cursor-pointer">
                                Adjuntar PEA oficial en PDF
                            </label>
                        </div>
                    )}

                    {ENABLE_P12_ELECTRONIC_SIGNATURE && (
                        <div className="pt-3 border-t border-border-thin space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-text-main flex items-center gap-1.5">
                                    <Shield size={13} className="text-brand" /> Firma electrónica (.p12)
                                </span>
                                <span className="text-[11px] text-text-dim">Opcional para PEA Oficial</span>
                            </div>

                            {Object.values(systemAttachments).some(v => v) ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 animate-fade-in">
                                    <div className="space-y-1">
                                        <label className="text-xs font-medium text-text-dim">Archivo de firma (.p12)</label>
                                        <input
                                            type="file"
                                            accept=".p12,.pfx"
                                            onChange={e => setSignatureFile(e.target.files?.[0] || null)}
                                            className="w-full text-xs text-text-dim file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:font-medium file:bg-bg-deep file:text-text-main hover:file:opacity-85 file:cursor-pointer border border-border-thin rounded p-1.5 bg-bg-deep/20"
                                        />
                                        {signatureFile && (
                                            <span className="text-xs text-brand block mt-0.5 truncate">
                                                {signatureFile.name} ({(signatureFile.size / 1024).toFixed(1)} KB)
                                            </span>
                                        )}
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-xs font-medium text-text-dim">Contraseña del certificado</label>
                                        <input
                                            type="password"
                                            className="input-vercel !py-1.5 text-xs font-mono"
                                            placeholder="Clave .p12"
                                            value={signaturePassword}
                                            onChange={e => setSignaturePassword(e.target.value)}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <p className="text-xs text-text-dim">
                                    Active la opción de adjuntar PEA oficial en PDF para firmar con certificado .p12.
                                </p>
                            )}
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-text-dim">
                            Archivos desde tu equipo
                        </label>
                        <input
                            type="file"
                            multiple
                            onChange={handleFileChange}
                            className="w-full text-xs text-text-dim file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-surface file:text-text-main hover:file:bg-surface-hover file:cursor-pointer border border-border-thin rounded-xl p-2 bg-surface/30"
                        />

                        {attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-2">
                                {attachments.map((att, i) => (
                                    <div key={i} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border-thin bg-surface text-xs font-mono">
                                        <span className="truncate max-w-[150px]">{att.name}</span>
                                        <span className="text-[11px] text-text-dim">({(att.size / 1024).toFixed(1)} KB)</span>
                                        <button
                                            type="button"
                                            onClick={() => removeAttachment(i)}
                                            className="text-text-dim hover:text-error transition-colors cursor-pointer"
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Notification Result Banner */}
                {sendResult && (
                    <div className={`p-4 rounded-xl border flex items-start gap-3 ${sendResult.success ? 'bg-success-subtle border-success/30 text-success' : 'bg-error-subtle border-error/30 text-error'}`}>
                        {sendResult.success ? <CheckCircle2 size={18} className="shrink-0 mt-0.5" /> : <AlertTriangle size={18} className="shrink-0 mt-0.5" />}
                        <div className="text-xs font-medium leading-relaxed">{sendResult.message}</div>
                    </div>
                )}

                {/* Dispatch Button */}
                <button
                    type="submit"
                    disabled={sending}
                    className="w-full btn-vercel-primary py-2.5 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                    {sending ? 'Enviando correos...' : 'Enviar correo'}
                </button>
            </form>
        </div>
    );
};

export default EmailComposerSection;
