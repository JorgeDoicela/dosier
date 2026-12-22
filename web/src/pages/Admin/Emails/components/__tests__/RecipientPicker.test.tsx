import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RecipientPicker, type RecipientPickerProps } from '../RecipientPicker';

const mockGetGroups = vi.fn();
const mockSearchRecipients = vi.fn();

vi.mock('../../../../../services/emailService', () => ({
    emailService: {
        getGroups: (...args: any[]) => mockGetGroups(...args),
        searchRecipients: (...args: any[]) => mockSearchRecipients(...args),
        previewAudience: vi.fn().mockResolvedValue({ total_recipients: 0, sample: [] }),
    },
}));

vi.mock('../../../../../components/Common/GeistSelect', () => ({
    GeistSelect: ({ value, onChange, children, placeholder }: any) => (
        <select
            aria-label={placeholder || 'select'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
        >
            {children}
        </select>
    ),
}));

vi.mock('../EmailGroupSelector', () => ({
    default: () => <div data-testid="mock-group-selector">GroupSelector</div>,
}));

const baseProps = (overrides: Partial<RecipientPickerProps> = {}): RecipientPickerProps => ({
    scope: {
        isGlobalScope: true,
        allowedBroadcastRoles: ['dosier_docente'],
        allowedCarreraIds: [],
        availableModalidades: [],
    },
    carreras: [
        { idCarrera: 1, carrera1: 'Software' },
        { idCarrera: 2, carrera1: 'Redes' },
    ],
    periodos: [],
    selected: [],
    onSelected: vi.fn(),
    selectedGroupIds: [],
    onSelectedGroupIds: vi.fn(),
    soloElegibles: false,
    onSoloElegibles: vi.fn(),
    broadcastRole: '',
    onBroadcastRole: vi.fn(),
    broadcastCarreraId: '',
    onBroadcastCarreraId: vi.fn(),
    selectedCarreraIds: [],
    onSelectedCarreraIds: vi.fn(),
    selectedModalidadIds: [],
    onSelectedModalidadIds: vi.fn(),
    selectedPeaEstado: '',
    onSelectedPeaEstado: vi.fn(),
    selectedPeriodoFiltro: '',
    onSelectedPeriodoFiltro: vi.fn(),
    ...overrides,
});

describe('RecipientPicker', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetGroups.mockResolvedValue([
            {
                id_grupo: 5,
                nombre: 'Comisión PEA',
                total_miembros: 4,
                nombre_carrera: 'Software',
                solo_elegibles: true,
            },
            {
                idGrupo: 6,
                nombre: 'General',
                totalMiembros: 2,
                nombreCarrera: null,
                soloElegibles: false,
            },
            { id_grupo: 0, nombre: 'Invalido' },
        ]);
        mockSearchRecipients.mockResolvedValue([
            {
                id_usuario: 10,
                nombre_completo: 'María López',
                email: 'maria@istpet.edu.ec',
                type: 'DOCENTE',
                elegible: true,
            },
        ]);
    });

    it('carga grupos guardados, alterna selección de grupos, soloElegibles y muestra resumen combinado', async () => {
        let groupIds: number[] = [];
        const setGroupIds = vi.fn((updater: any) => {
            groupIds = typeof updater === 'function' ? updater(groupIds) : updater;
        });
        const onSoloElegibles = vi.fn();

        const { rerender } = render(
            <RecipientPicker
                {...baseProps({
                    selected: [
                        { idUsuario: 1, nombre: 'Juan', email: 'juan@istpet.edu.ec', tipo: 'DOCENTE' },
                        { idUsuario: 2, nombre: 'Ana', email: 'ana@istpet.edu.ec', tipo: 'DOCENTE' },
                    ],
                    selectedGroupIds: [5],
                    onSelectedGroupIds: setGroupIds,
                    soloElegibles: false,
                    onSoloElegibles,
                    broadcastRole: 'dosier_docente',
                })}
            />
        );

        await waitFor(() => {
            expect(screen.getByText(/Comisión PEA \(4\)/)).toBeInTheDocument();
        });
        expect(screen.getByText('2 personas · 1 grupo · segmentación')).toBeInTheDocument();

        // Click active group to remove
        groupIds = [5];
        fireEvent.click(screen.getByText(/Comisión PEA \(4\)/));
        expect(setGroupIds).toHaveBeenCalled();
        expect(groupIds).toEqual([]);

        // Click inactive group to add
        fireEvent.click(screen.getByText(/General \(2\)/));
        expect(groupIds).toEqual([6]);

        // Toggle soloElegibles checkbox
        const checkbox = screen.getByRole('checkbox');
        fireEvent.click(checkbox);
        expect(onSoloElegibles).toHaveBeenCalledWith(true);

        // Switch mode to difusion and back (including no-op on same mode)
        fireEvent.click(screen.getByRole('button', { name: 'Segmentación dinámica' }));
        expect(screen.getByTestId('mock-group-selector')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Segmentación dinámica' }));
        fireEvent.click(screen.getByRole('button', { name: 'Personas y grupos' }));

        // Re-render with empty summary
        rerender(
            <RecipientPicker
                {...baseProps({
                    selected: [],
                    selectedGroupIds: [],
                    broadcastRole: '',
                })}
            />
        );
        expect(screen.getByText('Sin destinatarios')).toBeInTheDocument();
    });

    it('maneja fallo al cargar grupos guardados silenciosamente', async () => {
        mockGetGroups.mockRejectedValueOnce(new Error('network error'));
        render(<RecipientPicker {...baseProps()} />);
        await waitFor(() => {
            expect(mockGetGroups).toHaveBeenCalled();
        });
        expect(screen.queryByText('Grupos de personas')).not.toBeInTheDocument();
    });
});
