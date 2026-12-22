import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlanAnaliticoProperties } from '../PlanAnaliticoProperties';
import type { DocumentBlock } from '../../../types';

vi.mock('../SharedColorPicker', () => ({
    ColorPickerField: ({ label, value, onChange }: any) => (
        <div>
            <label>{label}</label>
            <input
                aria-label={label}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
        </div>
    ),
}));

const makeBlock = (type: string, config: Record<string, any> = {}): DocumentBlock =>
    ({
        id: 'blk-1',
        type,
        title: 'Título Base',
        isActive: true,
        config,
    }) as any;

describe('PlanAnaliticoProperties', () => {
    it('actualiza todas las propiedades de plan_analitico_general_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_general_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        const inputs = screen.getAllByRole('textbox');
        fireEvent.change(inputs[0], { target: { value: 'Nuevo Encabezado' } });
        fireEvent.change(inputs[1], { target: { value: '1. DATOS' } });
        fireEvent.change(inputs[2], { target: { value: 'Cabecera Tabla' } });
        fireEvent.change(screen.getByLabelText('Color institucional de cabecera'), {
            target: { value: '#0070f3' },
        });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'documentTitle', 'Nuevo Encabezado');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'sectionTitle', '1. DATOS');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'headerText', 'Cabecera Tabla');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'headerColor', '#0070f3');
    });

    it('actualiza propiedades de plan_analitico_objective_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_objective_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        const inputs = screen.getAllByRole('textbox');
        fireEvent.change(inputs[0], { target: { value: '2. OBJETIVO' } });
        fireEvent.change(inputs[1], { target: { value: 'Guía docente' } });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'title', '2. OBJETIVO');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'placeholder', 'Guía docente');
    });

    it('actualiza propiedades de plan_analitico_outcomes_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_outcomes_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        const inputs = screen.getAllByRole('textbox');
        fireEvent.change(inputs[0], { target: { value: '3. RESULTADOS' } });
        fireEvent.change(screen.getByLabelText('Color de cabecera de tabla'), {
            target: { value: '#112233' },
        });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'title', '3. RESULTADOS');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'headerColor', '#112233');
    });

    it('actualiza todas las propiedades y horas de plan_analitico_methodology_matrix_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_methodology_matrix_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        const inputs = screen.getAllByRole('textbox');
        // [0] title, [1] weeksLabel, [2] color, [3] docencia, [4] practico, [5] autonomo, [6] total
        fireEvent.change(inputs[0], { target: { value: '4. MATRIZ' } });
        fireEvent.change(inputs[1], { target: { value: '18 SEMANAS' } });
        fireEvent.change(screen.getByLabelText('Color de cabecera de matriz'), {
            target: { value: '#223344' },
        });
        fireEvent.change(inputs[3], { target: { value: '70' } });
        fireEvent.change(inputs[4], { target: { value: '30' } });
        fireEvent.change(inputs[5], { target: { value: '60' } });
        fireEvent.change(inputs[6], { target: { value: '160' } });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'title', '4. MATRIZ');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'weeksLabel', '18 SEMANAS');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'headerColor', '#223344');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'hours', expect.objectContaining({ docenciaHoras: '70' }));
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'hours', expect.objectContaining({ practicoHoras: '30' }));
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'hours', expect.objectContaining({ autonomoHoras: '60' }));
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'hours', expect.objectContaining({ totalHoras: '160' }));
    });

    it('actualiza propiedades de plan_analitico_resources_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_resources_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        fireEvent.change(screen.getByRole('textbox'), { target: { value: '5. RECURSOS' } });
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'aplica' } });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'title', '5. RECURSOS');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'adaptacionCurricular', 'aplica');
    });

    it('actualiza propiedades de plan_analitico_evaluation_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_evaluation_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        const inputs = screen.getAllByRole('textbox');
        fireEvent.change(inputs[0], { target: { value: '6. EVALUACIÓN' } });
        fireEvent.change(screen.getByLabelText('Color de cabecera de evaluación'), {
            target: { value: '#445566' },
        });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'title', '6. EVALUACIÓN');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'headerColor', '#445566');
    });

    it('actualiza propiedades y firmantes de plan_analitico_signatures_section', () => {
        const onUpdateConfig = vi.fn();
        render(
            <PlanAnaliticoProperties
                block={makeBlock('plan_analitico_signatures_section')}
                onUpdateConfig={onUpdateConfig}
            />
        );

        const textboxes = screen.getAllByRole('textbox');
        // [0] title, [1] color, [2..4] 3 signatories
        fireEvent.change(textboxes[0], { target: { value: '7. FIRMAS' } });
        fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '100' } });
        fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0' } });
        fireEvent.change(screen.getByLabelText('Color de cabecera de firmas'), {
            target: { value: '#556677' },
        });
        fireEvent.change(textboxes[2], { target: { value: 'Docente Titular' } });

        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'title', '7. FIRMAS');
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'signatureBoxHeight', 100);
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'signatureBoxHeight', 80);
        expect(onUpdateConfig).toHaveBeenCalledWith('blk-1', 'headerColor', '#556677');
        expect(onUpdateConfig).toHaveBeenCalledWith(
            'blk-1',
            'signatories',
            expect.arrayContaining([
                expect.objectContaining({ key: 'elaborado', cargo: 'Docente Titular' }),
            ])
        );
    });

    it('retorna null para un tipo de bloque desconocido', () => {
        const { container } = render(
            <PlanAnaliticoProperties
                block={makeBlock('unknown_block_type')}
                onUpdateConfig={vi.fn()}
            />
        );
        expect(container.firstChild).toBeNull();
    });
});
