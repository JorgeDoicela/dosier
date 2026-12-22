import React, { useMemo } from 'react';
import { GeistSelect, type GeistSelectOption } from './GeistSelect';
import { usePeriodosAcademicos } from '../../hooks/usePeriodosAcademicos';
import {
    formatPeriodoLabel,
    type FormatPeriodoLabelOptions,
    type PeriodoAcademicoDto
} from '../../services/periodosService';

export interface PeriodoSelectProps extends FormatPeriodoLabelOptions {
    value: string;
    onChange: (idPeriodo: string) => void;
    /**
     * Lista opcional si el contenedor ya consume `usePeriodosAcademicos()`.
     * Cuando se omite, el componente se conecta automáticamente al SSOT centralizado.
     */
    periodos?: PeriodoAcademicoDto[];
    includeAllOption?: boolean;
    allOptionLabel?: string;
    allOptionValue?: string;
    size?: 'sm' | 'md';
    placeholder?: string;
    disabled?: boolean;
    className?: string;
    id?: string;
    name?: string;
}

/**
 * Selector único y estandarizado de Períodos Académicos (SSOT).
 * Garantiza formato descriptivo oficial, indicador de vigencia y sincronización con `usePeriodosAcademicos`.
 */
export const PeriodoSelect: React.FC<PeriodoSelectProps> = ({
    value,
    onChange,
    periodos: periodosProp,
    includeAllOption = false,
    allOptionLabel = 'Todos los períodos',
    allOptionValue = '',
    size,
    showActiveBadge = true,
    activeBadgeText = 'Activo',
    showCode = false,
    placeholder = 'Seleccionar período...',
    disabled = false,
    className = '',
    id,
    name
}) => {
    const hookResult = usePeriodosAcademicos(periodosProp === undefined);
    const periodos = periodosProp ?? hookResult.periodos;

    const options = useMemo<GeistSelectOption[]>(() => {
        const mapped: GeistSelectOption[] = periodos
            .filter(p => Boolean(p.id_periodo))
            .map(p => ({
                value: p.id_periodo,
                label: formatPeriodoLabel(p, {
                    showActiveBadge,
                    activeBadgeText,
                    showCode
                })
            }));

        if (includeAllOption) {
            return [{ value: allOptionValue, label: allOptionLabel }, ...mapped];
        }

        return mapped;
    }, [periodos, includeAllOption, allOptionLabel, allOptionValue, showActiveBadge, activeBadgeText, showCode]);

    return (
        <GeistSelect
            id={id}
            name={name}
            value={value}
            onChange={val => onChange(String(val))}
            options={options}
            placeholder={placeholder}
            disabled={disabled}
            size={size}
            className={className}
        />
    );
};

export default PeriodoSelect;
