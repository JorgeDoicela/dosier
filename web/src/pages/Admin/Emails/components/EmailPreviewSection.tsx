import React, { useEffect, useRef, useState } from 'react';
import { Mail } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

export interface EmailPreviewSectionProps {
    parsedPreview: {
        subject: string;
        body: string;
        fullHtml: string;
        recipientName: string;
    };
    previewReplacements: Record<string, string>;
}

const extractBodyInnerHtml = (fullHtml: string): string | null => {
    const match = fullHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    return match ? match[1] : null;
};

const getIsDarkTheme = (): boolean =>
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'dark';

export const EmailPreviewSection: React.FC<EmailPreviewSectionProps> = ({
    parsedPreview,
    previewReplacements
}) => {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const initializedRef = useRef(false);
    const [isDark, setIsDark] = useState<boolean>(getIsDarkTheme);

    useEffect(() => {
        const observer = new MutationObserver(() => {
            setIsDark(getIsDarkTheme());
        });
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme']
        });
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!parsedPreview.fullHtml) {
            initializedRef.current = false;
            return;
        }

        const iframe = iframeRef.current;
        const doc = iframe?.contentDocument;
        if (!doc) return;

        if (!initializedRef.current || !doc.body || !doc.body.innerHTML) {
            doc.open();
            doc.write(parsedPreview.fullHtml);
            doc.close();
            initializedRef.current = true;
        } else {
            const nextBody = extractBodyInnerHtml(parsedPreview.fullHtml);
            if (nextBody !== null) {
                doc.body.innerHTML = nextBody;
            } else {
                doc.open();
                doc.write(parsedPreview.fullHtml);
                doc.close();
            }
        }

        doc.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    }, [parsedPreview.fullHtml, isDark]);

    useEffect(() => {
        const doc = iframeRef.current?.contentDocument;
        if (doc?.documentElement) {
            doc.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        }
    }, [isDark]);

    return (
        <div>
            <div className="rounded-xl border border-[#d1d1d1] dark:border-zinc-800 overflow-hidden shadow-md bg-white dark:bg-zinc-950 min-h-[520px] flex flex-col transition-colors">
                {/* Barra superior estilo cliente de correo */}
                <div className="bg-[#f0f0f0] dark:bg-zinc-900 border-b border-[#d1d1d1] dark:border-zinc-800 px-4 py-3 flex items-start justify-between gap-3 transition-colors">
                    <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#0070f3] text-white flex items-center justify-center text-sm font-bold shrink-0 shadow-sm">
                            DO
                        </div>
                        <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#242424] dark:text-zinc-100 truncate">
                                DOSIER — Gestión Curricular
                            </div>
                            <div className="text-xs text-[#616161] dark:text-zinc-400 mt-0.5 truncate">
                                Para: <span className="font-medium text-[#242424] dark:text-zinc-200">{parsedPreview.recipientName}</span>
                                {previewReplacements['[[destinatario_email]]'] && (
                                    <span className="text-[#616161] dark:text-zinc-400"> &lt;{previewReplacements['[[destinatario_email]]']}&gt;</span>
                                )}
                            </div>
                            <div className="text-xs font-semibold text-[#242424] dark:text-zinc-100 mt-1.5 truncate">
                                {parsedPreview.subject || '(Sin asunto)'}
                            </div>
                        </div>
                    </div>
                    <span className="text-[10px] text-[#616161] dark:text-zinc-400 shrink-0 whitespace-nowrap">
                        {format(new Date(), "EEE dd/MM/yyyy HH:mm", { locale: es })}
                    </span>
                </div>

                {/* Cuerpo del correo con plantilla maestra */}
                <div className="flex-1 bg-white dark:bg-zinc-950 min-h-[420px] transition-colors">
                    {parsedPreview.fullHtml ? (
                        <iframe
                            ref={iframeRef}
                            title="Vista previa del correo institucional"
                            className="w-full h-[min(78vh,740px)] border-0 bg-white dark:bg-zinc-950"
                            sandbox="allow-same-origin"
                        />
                    ) : (
                        <div className="flex flex-col items-center justify-center h-64 text-gray-400 dark:text-zinc-500">
                            <Mail size={32} className="stroke-1 opacity-40 mb-2" />
                            <span className="text-xs">Seleccione un tipo de comunicación</span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default EmailPreviewSection;
