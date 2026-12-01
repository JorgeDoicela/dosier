/**
 * Vista previa del correo con el mismo layout institucional que MasterLayout.html (backend).
 */
import { escapeHtml, getTokenLabel } from './emailEngineConfig';

const SKIP_EXTRA_KEYS = new Set([
    '[[destinatario_nombre]]',
    '[[destinatario_email]]',
    '[[anio_actual]]',
    '[[institucion_nombre]]',
    '[[sistema_url]]',
    '[[mensaje_adicional]]'
]);

const CONTEXT_TOKEN_PREFIXES: Record<string, string[]> = {
    PEA: ['pea_'],
    Periodo: ['periodo_']
};

export function clearContextTokenValues(
    prev: Record<string, string>,
    contextType: string
): Record<string, string> {
    const prefixes = CONTEXT_TOKEN_PREFIXES[contextType] ?? [];
    const next = { ...prev };
    Object.keys(next).forEach(tok => {
        const inner = tok.replace(/\[\[|\]\]/g, '').toLowerCase();
        if (prefixes.some(p => inner.startsWith(p))) {
            next[tok] = '';
        }
    });
    return next;
}

/** Quita cabecera/pie duplicados de plantillas legacy (el layout maestro ya los incluye). */
export function extractInnerContent(html: string): string {
    if (!html?.trim()) return '<p></p>';

    let slice = html;

    const h2Match = slice.match(/<h2\b/i);
    if (h2Match?.index != null) {
        slice = slice.slice(h2Match.index);
        slice = slice.replace(/<h2[^>]*>[\s\S]*?<\/h2>\s*/i, '');
    }

    slice = slice.replace(
        /<div[^>]*border-top:\s*1px\s+solid\s+#eaeaea[\s\S]*$/i,
        ''
    );
    slice = slice.replace(
        /<p[^>]*>[\s\S]{0,200}correo automático[\s\S]*?<\/p>\s*/i,
        ''
    );

    return slice.trim() || '<p></p>';
}

/** Elimina bloques embebidos de detalles cuando no hay instancia vinculada. */
export function stripEmbeddedContextBlocks(html: string): string {
    let result = html;
    result = result.replace(
        /<div[^>]*background-color:\s*#fafafa[^>]*>[\s\S]*?<\/table>\s*<\/div>/gi,
        ''
    );
    return result;
}

export function buildExtraDataForPreview(
    replacements: Record<string, string>
): Record<string, string> | undefined {
    const rows: Record<string, string> = {};
    Object.entries(replacements).forEach(([key, value]) => {
        if (SKIP_EXTRA_KEYS.has(key)) return;
        if (!value?.trim()) return;
        if (key.toLowerCase().includes('url') && value.startsWith('http')) return;
        const label = getTokenLabel(key);
        rows[label] = value.trim();
    });
    return Object.keys(rows).length > 0 ? rows : undefined;
}

export function resolveActionUrlForPreview(
    replacements: Record<string, string>,
    bodyHtml: string,
    origin: string
): string | undefined {
    const priorityKeys = [
        '[[action_url]]',
        '[[url_accion]]',
        '[[pea_workspace_url]]',
        '[[pea_revision_url]]'
    ];
    for (const key of priorityKeys) {
        const val = replacements[key]?.trim();
        if (!val) continue;
        if (val.startsWith('http')) return val;
        if (val.startsWith('/')) return `${origin.replace(/\/$/, '')}${val}`;
    }
    const hrefMatch = bodyHtml.match(/<a\s+[^>]*href=["']([^"']+)["']/i);
    if (hrefMatch) {
        const href = hrefMatch[1];
        if (href.startsWith('http')) return href;
        if (href.startsWith('/')) return `${origin.replace(/\/$/, '')}${href}`;
    }
    return undefined;
}

function escapeAttr(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export interface MasterPreviewParams {
    title: string;
    recipientName: string;
    innerBodyHtml: string;
    origin: string;
    actionUrl?: string;
    extraData?: Record<string, string>;
}

/** HTML completo del correo institucional (equivalente a MasterLayout.html renderizado). */
export function renderMasterLayoutPreview(params: MasterPreviewParams): string {
    const {
        title,
        recipientName,
        innerBodyHtml,
        origin,
        actionUrl,
        extraData
    } = params;

    const logoIstpetLight = `${origin.replace(/\/$/, '')}${import.meta.env.BASE_URL}logo_istpet_negro.png`;
    const logoDosierLight = `${origin.replace(/\/$/, '')}${import.meta.env.BASE_URL}logo_negro.png`;
    const logoIstpetDark = `${origin.replace(/\/$/, '')}${import.meta.env.BASE_URL}logo_istpet_blanco.png`;
    const logoDosierDark = `${origin.replace(/\/$/, '')}${import.meta.env.BASE_URL}logo_blanco.png`;
    const bodyContent = extractInnerContent(innerBodyHtml);
    const anio = new Date().getFullYear();

    const extraRows = extraData
        ? Object.entries(extraData)
            .map(
                ([key, value]) => `
            <tr>
                <td class="email-extra-key">${escapeAttr(key)}:</td>
                <td class="email-extra-val">${escapeHtml(value)}</td>
            </tr>`
            )
            .join('')
        : '';

    const extraBlock =
        extraRows.length > 0
            ? `
                    <div class="email-extra-box">
                        <h3 class="email-extra-title">Detalles de la Notificación</h3>
                        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size: 13px;">
                            ${extraRows}
                        </table>
                    </div>`
            : '';

    const actionBlock = actionUrl
        ? `
                    <div style="text-align: center; margin: 32px 0 28px 0;">
                        <a href="${escapeAttr(actionUrl)}" class="email-action-btn">VER DETALLES EN DOSIER</a>
                    </div>`
        : '';

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeAttr(title)}</title>
<style>
:root {
    --email-bg: #ffffff;
    --email-surface: #fafafa;
    --email-border: #eaeaea;
    --email-row-border: #f0f0f0;
    --email-text-strong: #000000;
    --email-text-body: #333333;
    --email-text-muted: #666666;
    --email-text-subtle: #888888;
    --email-btn-bg: #000000;
    --email-btn-fg: #ffffff;
    --email-link: #0070f3;
}
html[data-theme="dark"] {
    color-scheme: dark;
    --email-bg: #131720;
    --email-surface: #181d27;
    --email-border: #222938;
    --email-row-border: #222938;
    --email-text-strong: #f2f4f7;
    --email-text-body: #d0d5dd;
    --email-text-muted: #98a2b3;
    --email-text-subtle: #98a2b3;
    --email-btn-bg: #0070f3;
    --email-btn-fg: #ffffff;
    --email-link: #60a5fa;
}
body, table, td, p, a, div, span, h1, h2, h3 { font-family: Segoe UI, Arial, sans-serif !important; }
html, body { margin: 0; padding: 0; background-color: var(--email-bg); color: var(--email-text-body); transition: background-color 0.2s ease, color 0.2s ease; }
.email-shell, .email-table { width: 100%; background-color: var(--email-bg); transition: background-color 0.2s ease; }
.logo-dark { display: none !important; }
.logo-light { display: block !important; }
html[data-theme="dark"] .logo-light { display: none !important; }
html[data-theme="dark"] .logo-dark { display: block !important; }
.email-brand-title { color: var(--email-text-strong); margin: 0; font-size: 15px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; text-align: center; }
.email-brand-subtitle { color: var(--email-text-muted); margin: 6px 0 0; font-size: 10px; font-weight: 500; letter-spacing: 0.5px; text-transform: uppercase; text-align: center; }
.email-greeting { color: var(--email-text-strong); font-size: 20px; margin: 0 0 16px; font-weight: 600; }
.email-body-content { color: var(--email-text-body); font-size: 14px; line-height: 1.6; margin: 0 0 20px; }
.email-body-content a { color: var(--email-link); }
html[data-theme="dark"] .email-body-content,
html[data-theme="dark"] .email-body-content p,
html[data-theme="dark"] .email-body-content div,
html[data-theme="dark"] .email-body-content span,
html[data-theme="dark"] .email-body-content li,
html[data-theme="dark"] .email-body-content td { color: var(--email-text-body) !important; }
html[data-theme="dark"] .email-body-content strong,
html[data-theme="dark"] .email-body-content b,
html[data-theme="dark"] .email-body-content h1,
html[data-theme="dark"] .email-body-content h2,
html[data-theme="dark"] .email-body-content h3 { color: var(--email-text-strong) !important; }
html[data-theme="dark"] .email-body-content a { color: var(--email-link) !important; }
html[data-theme="dark"] .email-body-content [style*="background-color: #fafafa"],
html[data-theme="dark"] .email-body-content [style*="background-color:#fafafa"],
html[data-theme="dark"] .email-body-content [style*="background: #fafafa"],
html[data-theme="dark"] .email-body-content [style*="background:#fafafa"],
html[data-theme="dark"] .email-body-content [style*="background-color: #f9fafb"],
html[data-theme="dark"] .email-body-content [style*="background-color: #ffffff"],
html[data-theme="dark"] .email-body-content [style*="background-color:#ffffff"] {
    background-color: var(--email-surface) !important;
    border-color: var(--email-border) !important;
}
.email-extra-box { margin: 28px 0; background-color: var(--email-surface); border-radius: 8px; padding: 18px 20px; border: 1px solid var(--email-border); }
.email-extra-title { margin: 0 0 12px 0; font-size: 11px; color: var(--email-text-muted); text-transform: uppercase; letter-spacing: 1px; font-weight: 600; }
.email-extra-key { padding: 8px 0; color: var(--email-text-muted); width: 35%; vertical-align: top; border-bottom: 1px solid var(--email-row-border); font-size: 13px; }
.email-extra-val { padding: 8px 0; color: var(--email-text-strong); font-weight: 500; vertical-align: top; border-bottom: 1px solid var(--email-row-border); font-size: 13px; }
.email-action-btn { background-color: var(--email-btn-bg); color: var(--email-btn-fg) !important; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 14px; display: inline-block; }
.email-help-note { color: var(--email-text-subtle); font-size: 12px; line-height: 1.5; margin: 28px 0 0; }
.email-footer-sig { margin-top: 32px; padding-top: 20px; border-top: 1px solid var(--email-border); }
.email-footer-inst { color: var(--email-text-strong); font-size: 13px; margin: 0 0 2px; font-weight: 600; }
.email-footer-sub { color: var(--email-text-subtle); font-size: 11px; margin: 0; }
.email-lopdp { margin-top: 20px; background-color: var(--email-surface); border-radius: 8px; padding: 14px; border: 1px solid var(--email-border); }
.email-lopdp p { color: var(--email-text-muted); font-size: 10.5px; line-height: 1.6; margin: 0; }
</style>
</head>
<body>
<div class="email-shell">
<table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" class="email-table">
<tr>
<td style="padding:32px 32px 12px 32px;">
<table width="100%"><tr>
<td align="left">
<img src="${logoIstpetLight}" alt="ISTPET" height="38" class="logo-light" style="border:0;">
<img src="${logoIstpetDark}" alt="ISTPET" height="38" class="logo-dark" style="border:0;">
</td>
<td align="right">
<img src="${logoDosierLight}" alt="DOSIER" height="32" class="logo-light" style="border:0;">
<img src="${logoDosierDark}" alt="DOSIER" height="32" class="logo-dark" style="border:0;">
</td>
</tr></table>
<div style="height:6px;">&nbsp;</div>
<p class="email-brand-title">SISTEMA DOSIER</p>
<p class="email-brand-subtitle">Sistema de Gestión Curricular · ISTPET</p>
</td>
</tr>
<tr>
<td style="padding:24px 32px 32px 32px;">
<h2 class="email-greeting">Hola ${escapeAttr(recipientName)},</h2>
<div class="email-body-content">${bodyContent}</div>
${extraBlock}
${actionBlock}
<p class="email-help-note">Si tiene alguna duda sobre esta notificación, puede responder directamente a este correo o contactarnos a través de nuestra plataforma institucional.</p>
<div class="email-footer-sig">
<p class="email-footer-inst">Tecnológico Traversari</p>
<p class="email-footer-sub">Excelencia Académica y Tecnológica · ISTPET ${anio}</p>
</div>
<div class="email-lopdp">
<p>Aviso de Protección de Datos (LOPDP): Sus datos personales son tratados exclusivamente para gestionar procesos curriculares y Programas de Estudio de Asignatura (PEA) en el sistema DOSIER del ISTPET.</p>
</div>
</td>
</tr>
</table>
</div>
</body>
</html>`;
}
