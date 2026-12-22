import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExpedienteDetailFolio } from '../ExpedienteDetailFolio';
import type {
    PortfolioDocumentSummary,
    TemplateCatalogItem,
} from '../../../../../services/documentPortfolioService';

const singleTemplate: TemplateCatalogItem = {
    code: 'PLAN_ANALITICO',
    name: '2. Plan Analítico',
    cardinality: 'SINGLE',
    has_inheritance: true,
    source_template_code: 'PEA_OFICIAL',
    requires_signature: true,
    allows_collaboration: true,
};

const multipleTemplate: TemplateCatalogItem = {
    code: 'GUIA_APE',
    name: 'Guía APE',
    cardinality: 'MULTIPLE',
    has_inheritance: true,
    source_template_code: 'PEA_OFICIAL',
    requires_signature: true,
    allows_collaboration: true,
};

const baseDoc: PortfolioDocumentSummary = {
    uuid: 'doc-1',
    template_code: 'PLAN_ANALITICO',
    title: 'Plan Analítico',
    workflow_state: 'EnRevision',
    firmas_completadas: 1,
    firmas_requeridas: 2,
    sequence_number: 1,
    colaboradores_activos: 1,
    colaboradores_pendientes: 2,
    has_parent_update: true,
};

describe('ExpedienteDetailFolio', () => {
    it('muestra resumen de colaboración, botón Colaboradores y navegación Anterior/Siguiente', () => {
        const onManageColaboradores = vi.fn();
        const onSelectStep = vi.fn();
        const onOpenInstance = vi.fn();

        render(
            <ExpedienteDetailFolio
                template={singleTemplate}
                stepIndex={1}
                totalSteps={3}
                instances={[baseDoc]}
                parentName="1. PEA Oficial"
                busyCode={null}
                syncingUuid={null}
                onCreateDocument={vi.fn()}
                onOpenInstance={onOpenInstance}
                onManageColaboradores={onManageColaboradores}
                onSyncFromParent={vi.fn()}
                onSelectStep={onSelectStep}
            />
        );

        expect(screen.getByText('1 activo · 2 pendientes')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Colaboradores (3)' }));
        expect(onManageColaboradores).toHaveBeenCalledWith(baseDoc, 'Plan Analítico');

        fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
        expect(onSelectStep).toHaveBeenCalledWith(0);

        fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
        expect(onSelectStep).toHaveBeenCalledWith(2);
    });

    it('soporta reviewMode en plantilla SINGLE con Ver en editor y Revisar documento / Ver dictamen', () => {
        const onOpenInstance = vi.fn();
        const onReviewInstance = vi.fn();

        const { rerender } = render(
            <ExpedienteDetailFolio
                template={singleTemplate}
                stepIndex={0}
                totalSteps={2}
                instances={[baseDoc]}
                busyCode={null}
                syncingUuid={null}
                readOnly={true}
                reviewMode={true}
                onCreateDocument={vi.fn()}
                onOpenInstance={onOpenInstance}
                onReviewInstance={onReviewInstance}
                onSyncFromParent={vi.fn()}
                onSelectStep={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Ver en editor' }));
        expect(onOpenInstance).toHaveBeenCalledWith(baseDoc);

        fireEvent.click(screen.getByRole('button', { name: 'Revisar documento' }));
        expect(onReviewInstance).toHaveBeenCalledWith(baseDoc);

        rerender(
            <ExpedienteDetailFolio
                template={singleTemplate}
                stepIndex={0}
                totalSteps={2}
                instances={[{ ...baseDoc, workflow_state: 'Aprobado', colaboradores_activos: 2, colaboradores_pendientes: 1 }]}
                busyCode={null}
                syncingUuid={null}
                readOnly={true}
                reviewMode={true}
                onCreateDocument={vi.fn()}
                onOpenInstance={onOpenInstance}
                onReviewInstance={onReviewInstance}
                onSyncFromParent={vi.fn()}
                onSelectStep={vi.fn()}
            />
        );

        expect(screen.getByText('2 activos · 1 pendiente')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Ver dictamen' })).toBeInTheDocument();
    });

    it('muestra mensaje readOnly cuando no hay instancia registrada en plantilla SINGLE', () => {
        render(
            <ExpedienteDetailFolio
                template={singleTemplate}
                stepIndex={0}
                totalSteps={1}
                instances={[]}
                busyCode={null}
                syncingUuid={null}
                readOnly={true}
                onCreateDocument={vi.fn()}
                onOpenInstance={vi.fn()}
                onSyncFromParent={vi.fn()}
                onSelectStep={vi.fn()}
            />
        );

        expect(screen.getByText('Sin registro en este período')).toBeInTheDocument();
    });

    it('en plantilla MULTIPLE permite sincronizar, gestionar colaboradores y revisar instancias', () => {
        const onSyncFromParent = vi.fn();
        const onManageColaboradores = vi.fn();
        const onReviewInstance = vi.fn();
        const instMultiple: PortfolioDocumentSummary = {
            ...baseDoc,
            uuid: 'ape-1',
            template_code: 'GUIA_APE',
            title: '',
            has_parent_update: true,
            colaboradores_activos: 0,
            colaboradores_pendientes: 1,
        };

        render(
            <ExpedienteDetailFolio
                template={multipleTemplate}
                stepIndex={0}
                totalSteps={1}
                instances={[instMultiple]}
                busyCode={null}
                syncingUuid={null}
                readOnly={false}
                reviewMode={true}
                onCreateDocument={vi.fn()}
                onOpenInstance={vi.fn()}
                onReviewInstance={onReviewInstance}
                onManageColaboradores={onManageColaboradores}
                onSyncFromParent={onSyncFromParent}
                onSelectStep={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Sincronizar' }));
        expect(onSyncFromParent).toHaveBeenCalledWith(instMultiple);

        fireEvent.click(screen.getByRole('button', { name: 'Colaboradores (1)' }));
        expect(onManageColaboradores).toHaveBeenCalledWith(instMultiple, 'Guía APE #1');

        fireEvent.click(screen.getByRole('button', { name: 'Revisar' }));
        expect(onReviewInstance).toHaveBeenCalledWith(instMultiple);
    });
});
