import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PeriodoSelect } from '../PeriodoSelect';
import {
    formatPeriodoLabel,
    type PeriodoAcademicoDto
} from '../../../services/periodosService';

const PERIODOS_MOCK: PeriodoAcademicoDto[] = [
    {
        id_periodo: 'OCT2026',
        detalle: 'OCTUBRE 2026 - MARZO 2027',
        nombre_periodo: 'OCTUBRE 2026 - MARZO 2027',
        es_activo: true
    },
    {
        id_periodo: 'ABR2026',
        detalle: 'ABRIL - SEPTIEMBRE 2026',
        nombre_periodo: 'ABRIL - SEPTIEMBRE 2026',
        es_activo: false
    }
];

describe('formatPeriodoLabel', () => {
    it('muestra nombre descriptivo oficial con indicador de activo por defecto', () => {
        expect(formatPeriodoLabel(PERIODOS_MOCK[0])).toBe('OCTUBRE 2026 - MARZO 2027 (Activo)');
        expect(formatPeriodoLabel(PERIODOS_MOCK[1])).toBe('ABRIL - SEPTIEMBRE 2026');
    });

    it('soporta showCode y activeBadgeText personalizado', () => {
        expect(
            formatPeriodoLabel(PERIODOS_MOCK[0], { showCode: true, activeBadgeText: 'Vigente' })
        ).toBe('OCTUBRE 2026 - MARZO 2027 (OCT2026 · Vigente)');
        expect(
            formatPeriodoLabel(PERIODOS_MOCK[1], { showCode: true, activeBadgeText: 'Vigente' })
        ).toBe('ABRIL - SEPTIEMBRE 2026 (ABR2026)');
    });

    it('hace fallback al id_periodo cuando detalle está vacío', () => {
        expect(
            formatPeriodoLabel({ id_periodo: 'OCT2025', detalle: '', es_activo: false })
        ).toBe('OCT2025');
    });
});

describe('PeriodoSelect', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renderiza el período seleccionado con nombre oficial y permite cambiarlo', () => {
        const onChange = vi.fn();
        render(
            <PeriodoSelect
                value="OCT2026"
                onChange={onChange}
                periodos={PERIODOS_MOCK}
            />
        );

        const trigger = screen.getByRole('button');
        expect(trigger).toHaveTextContent('OCTUBRE 2026 - MARZO 2027 (Activo)');

        fireEvent.click(trigger);
        fireEvent.click(screen.getByText('ABRIL - SEPTIEMBRE 2026'));

        expect(onChange).toHaveBeenCalledWith('ABR2026');
    });

    it('incluye la opción "Todos los períodos" cuando includeAllOption es true', () => {
        const onChange = vi.fn();
        render(
            <PeriodoSelect
                value=""
                onChange={onChange}
                periodos={PERIODOS_MOCK}
                includeAllOption
                allOptionLabel="Todos los períodos"
            />
        );

        const trigger = screen.getByRole('button');
        expect(trigger).toHaveTextContent('Todos los períodos');
    });

    it('soporta allOptionValue personalizado y prop size="sm"', () => {
        const onChange = vi.fn();
        render(
            <PeriodoSelect
                value="TODOS"
                onChange={onChange}
                periodos={PERIODOS_MOCK}
                includeAllOption
                allOptionValue="TODOS"
                allOptionLabel="Todos los períodos"
                size="sm"
            />
        );

        const trigger = screen.getByRole('button');
        expect(trigger).toHaveTextContent('Todos los períodos');

        fireEvent.click(trigger);
        fireEvent.click(screen.getByText('OCTUBRE 2026 - MARZO 2027 (Activo)'));
        expect(onChange).toHaveBeenCalledWith('OCT2026');
    });
});
