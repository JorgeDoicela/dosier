import type {
    PortfolioDocumentSummary,
    TemplateCatalogItem,
} from '../../../services/documentPortfolioService';

export interface StatusVisual {
    label: string;
    dotClass: string;
    textClass: string;
    isApproved: boolean;
    isObserved: boolean;
    isInProgress: boolean;
}

export const getStatusVisual = (state: string): StatusVisual => {
    const normalized = (state || '').toLowerCase();
    if (normalized === 'aprobado' || normalized === 'publicado') {
        return {
            label: 'Aprobado',
            dotClass: 'bg-emerald-500',
            textClass: 'text-emerald-700 dark:text-emerald-400',
            isApproved: true,
            isObserved: false,
            isInProgress: false,
        };
    }
    if (normalized === 'observado') {
        return {
            label: 'Con observaciones',
            dotClass: 'bg-amber-500',
            textClass: 'text-amber-700 dark:text-amber-400',
            isApproved: false,
            isObserved: true,
            isInProgress: false,
        };
    }
    if (
        normalized === 'enrevision' ||
        normalized === 'corregido' ||
        normalized === 'revisadocoord' ||
        normalized === 'revisadoacad'
    ) {
        const map: Record<string, string> = {
            enrevision: 'En revisión',
            corregido: 'Corregido',
            revisadocoord: 'Aval de carrera',
            revisadoacad: 'Aval académico',
        };
        return {
            label: map[normalized] || state,
            dotClass: 'bg-[#0070f3]',
            textClass: 'text-[#0070f3] dark:text-blue-400',
            isApproved: false,
            isObserved: false,
            isInProgress: true,
        };
    }
    if (normalized === 'borrador') {
        return {
            label: 'Borrador',
            dotClass: 'bg-slate-400',
            textClass: 'text-slate-600 dark:text-zinc-300',
            isApproved: false,
            isObserved: false,
            isInProgress: true,
        };
    }
    return {
        label: 'Sin iniciar',
        dotClass: 'bg-slate-300 dark:bg-zinc-700',
        textClass: 'text-slate-500 dark:text-zinc-400',
        isApproved: false,
        isObserved: false,
        isInProgress: false,
    };
};

export const isMultipleTemplate = (tpl: TemplateCatalogItem): boolean =>
    (tpl.cardinality || 'SINGLE').toUpperCase() === 'MULTIPLE';

export const cleanTemplateTitle = (name?: string | null): string => {
    if (!name) return '';
    return name.replace(/^\s*\d+\.\s*/, '').trim();
};

export const sortExpedienteTemplates = (
    templates: TemplateCatalogItem[]
): TemplateCatalogItem[] => {
    const singles = templates
        .filter((t) => !isMultipleTemplate(t))
        .sort((a, b) => {
            if (a.code === 'PEA_OFICIAL') return -1;
            if (b.code === 'PEA_OFICIAL') return 1;
            return a.name.localeCompare(b.name);
        });

    const multiples = templates
        .filter((t) => isMultipleTemplate(t))
        .sort((a, b) => a.name.localeCompare(b.name));

    return [...singles, ...multiples];
};

export const getTemplateSummaryState = (
    tpl: TemplateCatalogItem,
    instances: PortfolioDocumentSummary[]
): StatusVisual & { subtitle: string } => {
    if (isMultipleTemplate(tpl)) {
        if (instances.length === 0) {
            return {
                ...getStatusVisual(''),
                subtitle: 'Sin entregas registradas',
            };
        }
        const approvedCount = instances.filter(
            (d) => getStatusVisual(d.workflow_state).isApproved
        ).length;
        const observedCount = instances.filter(
            (d) => getStatusVisual(d.workflow_state).isObserved
        ).length;

        if (observedCount > 0) {
            return {
                ...getStatusVisual('Observado'),
                subtitle: `${instances.length} registrada(s) · ${observedCount} con observaciones`,
            };
        }
        if (approvedCount === instances.length) {
            return {
                ...getStatusVisual('Aprobado'),
                subtitle: `${approvedCount} aprobada(s)`,
            };
        }
        return {
            ...getStatusVisual('Borrador'),
            subtitle: `${instances.length} registrada(s) · ${approvedCount} aprobada(s)`,
        };
    }

    const inst = instances[0];
    const visual = getStatusVisual(inst?.workflow_state || '');
    return {
        ...visual,
        subtitle: visual.label,
    };
};

export const getDefaultTemplateDescription = (
    tpl: TemplateCatalogItem,
    parentName?: string
): string => {
    if (tpl.description && tpl.description.trim().length > 0) {
        return tpl.description.trim();
    }
    if (tpl.code === 'PEA_OFICIAL') {
        return 'Instrumento microcurricular base de la asignatura. Define datos generales, objetivos, contenidos, metodología, evaluación y bibliografía del período.';
    }
    if (isMultipleTemplate(tpl)) {
        return 'Instrumento seriado del período lectivo. Permite registrar múltiples entregas independientes asociadas a esta asignatura.';
    }
    if (tpl.has_inheritance && parentName) {
        return `Instrumento oficial del expediente de la asignatura. Sincroniza automáticamente estructura y datos base desde ${parentName}.`;
    }
    return 'Instrumento oficial del expediente docente requerido para el seguimiento académico de la asignatura durante el período lectivo.';
};
