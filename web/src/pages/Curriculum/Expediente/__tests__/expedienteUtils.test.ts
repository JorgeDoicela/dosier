import { describe, it, expect } from 'vitest';
import {
    getDefaultTemplateDescription,
    getTemplateSummaryState,
    cleanTemplateTitle,
    sortExpedienteTemplates,
    getStatusVisual,
} from '../expedienteUtils';
import type {
    PortfolioDocumentSummary,
    TemplateCatalogItem,
} from '../../../../services/documentPortfolioService';

const makeDoc = (state: string): PortfolioDocumentSummary => ({
    uuid: `doc-${state}`,
    template_code: 'GUIA_APE',
    workflow_state: state,
    firmas_completadas: 1,
    firmas_requeridas: 1,
    sequence_number: 1,
});

describe('expedienteUtils', () => {
    it('calcula estado resumen para plantillas múltiples con observados y todos aprobados', () => {
        const multipleTpl: TemplateCatalogItem = {
            code: 'GUIA_APE',
            name: 'Guía APE',
            cardinality: 'MULTIPLE',
            has_inheritance: false,
        };

        const withObserved = getTemplateSummaryState(multipleTpl, [
            makeDoc('Aprobado'),
            makeDoc('Observado'),
        ]);
        expect(withObserved.isObserved).toBe(true);
        expect(withObserved.subtitle).toContain('1 con observaciones');

        const allApproved = getTemplateSummaryState(multipleTpl, [
            makeDoc('Aprobado'),
            makeDoc('Publicado'),
        ]);
        expect(allApproved.isApproved).toBe(true);
        expect(allApproved.subtitle).toBe('2 aprobada(s)');
    });

    it('retorna la descripción personalizada de la plantilla si existe', () => {
        const tpl: TemplateCatalogItem = {
            code: 'SILABO',
            name: 'Sílabo',
            cardinality: 'SINGLE',
            has_inheritance: false,
            description: '  Descripción oficial personalizada del sílabo.  ',
        };

        expect(getDefaultTemplateDescription(tpl)).toBe('Descripción oficial personalizada del sílabo.');
    });

    it('limpia numeración de títulos y ordena PEA_OFICIAL primero', () => {
        expect(cleanTemplateTitle('1. PEA Oficial')).toBe('PEA Oficial');
        expect(cleanTemplateTitle(null)).toBe('');

        const sorted = sortExpedienteTemplates([
            { code: 'GUIA_APE', name: 'Guía APE', cardinality: 'MULTIPLE', has_inheritance: false },
            { code: 'SILABO', name: 'Sílabo', cardinality: 'SINGLE', has_inheritance: false },
            { code: 'PEA_OFICIAL', name: 'PEA Oficial', cardinality: 'SINGLE', has_inheritance: false },
        ]);
        expect(sorted.map((t) => t.code)).toEqual(['PEA_OFICIAL', 'SILABO', 'GUIA_APE']);
        expect(getStatusVisual('RevisadoCoord').label).toBe('Aval de carrera');
    });
});
