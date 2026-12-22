import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
    PlanAnaliticoGeneralSection,
    PlanAnaliticoObjectiveSection,
    PlanAnaliticoOutcomesSection,
    PlanAnaliticoMatrixSection,
    PlanAnaliticoResourcesSection,
    PlanAnaliticoEvaluationSection,
    PlanAnaliticoSignaturesSection,
} from '../index';
import { PlanAnaliticoProperties } from '../../../../../pages/Admin/Templates/components/properties/PlanAnaliticoProperties';
import {
    generatePlanAnaliticoGeneralHtml,
    generatePlanAnaliticoObjectiveHtml,
    generatePlanAnaliticoOutcomesHtml,
    generatePlanAnaliticoMatrixHtml,
    generatePlanAnaliticoResourcesHtml,
    generatePlanAnaliticoEvaluationHtml,
    generatePlanAnaliticoSignaturesHtml,
} from '../../../../../pages/Admin/Templates/utils/htmlGenerators/planAnaliticoGenerators';

vi.mock('../../../../../core/cowork/components/CoWorkField', () => ({
    CoWorkField: ({ name, onValueChange, placeholder }: any) => (
        <input
            data-testid={`cowork-${name}`}
            placeholder={placeholder}
            onChange={(e) => onValueChange?.(e.target.value)}
        />
    ),
}));

vi.mock('../../../../../core/cowork/components/CoWorkEditor', () => ({
    CoWorkEditor: ({ name, onValueChange }: any) => (
        <textarea
            data-testid={`cowork-editor-${name}`}
            onChange={(e) => onValueChange?.(e.target.value)}
        />
    ),
}));

const mockCowork: any = { session: { readOnly: false } };

describe('Plan Analítico 2026 — Secciones interactivas, Propiedades del Builder y HTML Handlebars', () => {
    it('renderiza Datos Informativos y Objetivo General con CoWork', () => {
        const onUpdate = vi.fn();
        render(
            <>
                <PlanAnaliticoGeneralSection
                    formData={{ NombreAsignatura: 'Arquitectura de Software' }}
                    cowork={mockCowork}
                    onUpdate={onUpdate}
                />
                <PlanAnaliticoObjectiveSection
                    formData={{}}
                    cowork={mockCowork}
                    onUpdate={onUpdate}
                />
            </>
        );

        expect(screen.getByText('Arquitectura de Software')).toBeInTheDocument();
        fireEvent.change(screen.getByTestId('cowork-HorarioTutoria'), { target: { value: 'Martes 15:00' } });
        fireEvent.change(screen.getByTestId('cowork-editor-ObjetivoGeneral'), { target: { value: '<p>Meta</p>' } });
        expect(onUpdate).toHaveBeenCalledWith('HorarioTutoria', 'Martes 15:00');
        expect(onUpdate).toHaveBeenCalledWith('ObjetivoGeneral', '<p>Meta</p>');
    });

    it('permite agregar, editar nivel (Inicial/Medio/Alto) y quitar Resultados de Aprendizaje', () => {
        const onUpdate = vi.fn();
        const { rerender } = render(
            <PlanAnaliticoOutcomesSection formData={{ ResultadosAprendizaje: [] }} cowork={mockCowork} onUpdate={onUpdate} />
        );

        fireEvent.click(screen.getByRole('button', { name: '+ Agregar resultado' }));
        expect(onUpdate).toHaveBeenCalledWith('ResultadosAprendizaje', [
            { id: 'RA1', description: '', level: 'Medio' },
        ]);

        rerender(
            <PlanAnaliticoOutcomesSection
                formData={{ ResultadosAprendizaje: [{ id: 'RA1', description: 'Analizar', level: 'Medio' }] }}
                cowork={mockCowork}
                onUpdate={onUpdate}
            />
        );
        fireEvent.change(screen.getByLabelText('Nivel de desarrollo RDA 1'), { target: { value: 'Alto' } });
        expect(onUpdate).toHaveBeenCalledWith('ResultadosAprendizaje', [
            { id: 'RA1', description: 'Analizar', level: 'Alto' },
        ]);

        fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
        expect(onUpdate).toHaveBeenCalledWith('ResultadosAprendizaje', []);
    });

    it('permite gestionar la Matriz de 19 Semanas (horas, unidades, temas y evaluaciones)', () => {
        const onUpdate = vi.fn();
        render(
            <PlanAnaliticoMatrixSection
                formData={{
                    HorasDocencia: 64,
                    HorasPractico: 32,
                    HorasAutonomo: 64,
                    TotalHoras: 160,
                    ResultadosAprendizaje: [{ id: 'RA1', description: 'RDA 1', level: 'Alto' }],
                }}
                cowork={mockCowork}
                onUpdate={onUpdate}
            />
        );

        fireEvent.change(screen.getByLabelText('Horas Docencia'), { target: { value: '76' } });
        expect(onUpdate).toHaveBeenCalledWith('HorasDocencia', 76);
        expect(onUpdate).toHaveBeenCalledWith('TotalHoras', 172);

        fireEvent.click(screen.getByRole('button', { name: '+ Agregar unidad' }));
        expect(onUpdate).toHaveBeenCalledWith('Unidades', expect.any(Array));

        fireEvent.click(screen.getAllByRole('button', { name: '+ Tema' })[0]);
        fireEvent.click(screen.getAllByRole('button', { name: '+ Evaluación' })[0]);
    });

    it('gestiona Adaptación Curricular, Recursos, Evaluación 10/10/10 y 3 Firmas', () => {
        const onUpdate = vi.fn();
        render(
            <>
                <PlanAnaliticoResourcesSection
                    formData={{ AdaptacionCurricular: 'aplica', AdaptacionDetalle: 'Tiempo extendido' }}
                    cowork={mockCowork}
                    onUpdate={onUpdate}
                />
                <PlanAnaliticoEvaluationSection formData={{}} cowork={mockCowork} onUpdate={onUpdate} />
                <PlanAnaliticoSignaturesSection formData={{}} cowork={mockCowork} onUpdate={onUpdate} />
            </>
        );

        fireEvent.click(screen.getByRole('button', { name: 'No aplica' }));
        expect(onUpdate).toHaveBeenCalledWith('AdaptacionCurricular', 'no_aplica');
        expect(onUpdate).toHaveBeenCalledWith('AdaptacionNoAplicaX', 'X');

        expect(screen.getByText('NOTA PARCIAL 1')).toBeInTheDocument();
        expect(screen.getByText('Coordinador Académico')).toBeInTheDocument();
    });

    it('renderiza PlanAnaliticoProperties para los 7 bloques y genera HTML Handlebars dinámico', () => {
        const onUpdateConfig = vi.fn();
        const blockTypes: any[] = [
            'plan_analitico_general_section',
            'plan_analitico_objective_section',
            'plan_analitico_outcomes_section',
            'plan_analitico_methodology_matrix_section',
            'plan_analitico_resources_section',
            'plan_analitico_evaluation_section',
            'plan_analitico_signatures_section',
        ];

        for (const type of blockTypes) {
            const { unmount } = render(
                <PlanAnaliticoProperties
                    block={{ id: `b-${type}`, type, title: type, isActive: true, config: {} }}
                    onUpdateConfig={onUpdateConfig}
                />
            );
            unmount();
        }

        const baseBlock: any = { id: 'b1', type: 'plan_analitico_general_section', title: 'Test', isActive: true, config: {} };
        expect(generatePlanAnaliticoGeneralHtml(baseBlock)).toContain('{{default NombreAsignatura');
        expect(generatePlanAnaliticoObjectiveHtml(baseBlock)).toContain('{{{ObjetivoGeneral}}}');
        expect(generatePlanAnaliticoOutcomesHtml(baseBlock)).toContain('{{#each ResultadosAprendizaje}}');
        expect(generatePlanAnaliticoMatrixHtml(baseBlock)).toContain('plan-analitico-landscape');
        expect(generatePlanAnaliticoResourcesHtml(baseBlock)).toContain('AdaptacionAplicaX');
        expect(generatePlanAnaliticoEvaluationHtml(baseBlock)).toContain('{{#each MatrizEvaluacion}}');
        expect(generatePlanAnaliticoSignaturesHtml(baseBlock)).toContain('Coordinador Académico');
    });
});
