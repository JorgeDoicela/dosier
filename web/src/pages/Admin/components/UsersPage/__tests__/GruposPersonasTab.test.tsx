import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { GruposPersonasTab } from '../GruposPersonasTab';

const mockAddToast = vi.fn();
const mockConfirm = vi.fn();
const mockGetGroups = vi.fn();
const mockSearchRecipients = vi.fn();
const mockCreateGroup = vi.fn();
const mockUpdateGroup = vi.fn();
const mockDeleteGroup = vi.fn();
const mockGetCarreras = vi.fn();

vi.mock('../../../../../services/emailService', () => ({
    emailService: {
        getGroups: (...args: any[]) => mockGetGroups(...args),
        searchRecipients: (...args: any[]) => mockSearchRecipients(...args),
        createGroup: (...args: any[]) => mockCreateGroup(...args),
        updateGroup: (...args: any[]) => mockUpdateGroup(...args),
        deleteGroup: (...args: any[]) => mockDeleteGroup(...args),
    },
}));

vi.mock('../../../../../services/carrerasService', () => ({
    getCarrerasInstitucionales: (...args: any[]) => mockGetCarreras(...args),
}));

vi.mock('../../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: mockAddToast }),
}));

vi.mock('../../../../../api/ConfirmContext', () => ({
    useConfirm: () => mockConfirm,
}));

vi.mock('../../../../../components/Common/GeistSelect', () => ({
    GeistSelect: ({ value, onChange, options = [], placeholder }: any) => (
        <select
            aria-label={placeholder || 'select'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
        >
            {options.map((opt: any) => (
                <option key={opt.value} value={opt.value}>
                    {opt.label}
                </option>
            ))}
        </select>
    ),
}));

describe('GruposPersonasTab', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetCarreras.mockResolvedValue([
            { id_carrera: 10, nombre: 'Desarrollo de Software' },
            { idCarrera: 20, carrera1: 'Administración' },
            { id_carrera: 0, nombre: 'Invalida' },
        ]);
        mockGetGroups.mockResolvedValue([
            {
                id_grupo: 1,
                nombre: 'Comisión Software',
                descripcion: 'Docentes de software',
                id_carrera: 10,
                nombre_carrera: 'Desarrollo de Software',
                solo_elegibles: true,
                miembros_user_ids: [101],
                miembros: [
                    {
                        id_usuario: 101,
                        nombre_completo: 'Ana Pérez',
                        email: 'ana@istpet.edu.ec',
                        elegible: true,
                    },
                ],
            },
            {
                idGrupo: 2,
                nombre: 'Institucional',
                descripcion: '',
                idCarrera: null,
                nombreCarrera: null,
                soloElegibles: false,
                miembrosUserIds: [],
                miembros: [],
            },
            {
                id_grupo: 0,
                nombre: 'Ignorado',
            },
        ]);
        mockSearchRecipients.mockResolvedValue([
            {
                id_usuario: 101,
                nombre_completo: 'Ana Pérez',
                email: 'ana@istpet.edu.ec',
                elegible: true,
            },
            {
                idUsuario: 102,
                nombreCompleto: 'Luis Gómez',
                email: 'luis@istpet.edu.ec',
                elegible: false,
            },
            {
                id_usuario: 0,
                nombre_completo: 'Sin ID',
                email: 'noid@istpet.edu.ec',
            },
        ]);
        mockCreateGroup.mockResolvedValue({});
        mockUpdateGroup.mockResolvedValue({});
        mockDeleteGroup.mockResolvedValue({});
        mockConfirm.mockResolvedValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('carga y renderiza grupos, estado vacío y maneja errores de carga', async () => {
        const { unmount } = render(<GruposPersonasTab />);
        expect(screen.getByText('Cargando grupos...')).toBeInTheDocument();

        await waitFor(() => {
            expect(screen.getByText('Comisión Software')).toBeInTheDocument();
        });
        expect(screen.getByText('Docentes de software')).toBeInTheDocument();
        expect(screen.getByText('Desarrollo de Software')).toBeInTheDocument();
        expect(screen.getByText('Solo elegibles')).toBeInTheDocument();
        expect(screen.getAllByText('Institucional').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('Todos los miembros')).toBeInTheDocument();
        expect(screen.queryByText('Ignorado')).not.toBeInTheDocument();
        unmount();

        // Empty list + carreras failure fallback
        mockGetGroups.mockResolvedValueOnce([]);
        mockGetCarreras.mockRejectedValueOnce(new Error('fail'));
        const r2 = render(<GruposPersonasTab />);
        await waitFor(() => {
            expect(screen.getByText('No hay grupos creados todavía.')).toBeInTheDocument();
        });
        r2.unmount();

        // getGroups failure
        mockGetGroups.mockRejectedValueOnce(new Error('network'));
        render(<GruposPersonasTab />);
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith(
                'Error de carga',
                'No se pudieron cargar los grupos de personas.',
                'error'
            );
        });
    });

    it('crea un grupo nuevo, busca y selecciona/deselecciona miembros, y maneja error al guardar', async () => {
        render(<GruposPersonasTab />);
        await waitFor(() => {
            expect(screen.getByText('Comisión Software')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: /Nuevo grupo/i }));
        expect(screen.getByText('Nuevo grupo de personas')).toBeInTheDocument();

        // Wait for debounced member search
        await waitFor(() => {
            expect(mockSearchRecipients).toHaveBeenCalled();
            expect(screen.getByText('Luis Gómez')).toBeInTheDocument();
        });

        // Fill fields
        fireEvent.change(screen.getByPlaceholderText(/Comisión Curricular/i), {
            target: { value: 'Grupo Nuevo' },
        });
        fireEvent.change(screen.getByPlaceholderText(/Propósito del grupo/i), {
            target: { value: 'Descripción nueva' },
        });
        fireEvent.change(screen.getByLabelText('Institucional (todas)'), {
            target: { value: '10' },
        });
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.change(screen.getByPlaceholderText(/Buscar persona/i), {
            target: { value: 'Luis' },
        });

        await waitFor(() => {
            expect(mockSearchRecipients).toHaveBeenLastCalledWith({
                search: 'Luis',
                carreraId: '10',
                limit: 30,
                soloElegibles: true,
            });
        });

        // Toggle member on, then off, then on again, then remove via chip
        const luisBtn = screen.getByText('Luis Gómez').closest('button')!;
        fireEvent.click(luisBtn);
        expect(screen.getByText('Miembros (1)')).toBeInTheDocument();

        // Toggle off via list
        fireEvent.click(luisBtn);
        expect(screen.getByText('Miembros (0)')).toBeInTheDocument();

        // Toggle Ana on and remove via chip
        const anaBtn = screen.getByText('Ana Pérez').closest('button')!;
        fireEvent.click(anaBtn);
        expect(screen.getByText('Miembros (1)')).toBeInTheDocument();
        const chipBtn = screen.getAllByRole('button', { name: /Ana Pérez/i })[0];
        fireEvent.click(chipBtn);
        expect(screen.getByText('Miembros (0)')).toBeInTheDocument();

        // Add Luis back and submit
        fireEvent.click(luisBtn);
        fireEvent.click(screen.getByRole('button', { name: /Guardar grupo/i }));

        await waitFor(() => {
            expect(mockCreateGroup).toHaveBeenCalledWith({
                nombre: 'Grupo Nuevo',
                descripcion: 'Descripción nueva',
                id_carrera: 10,
                solo_elegibles: true,
                activo: true,
                miembros_user_ids: [102],
            });
            expect(mockAddToast).toHaveBeenCalledWith(
                'Grupo creado',
                'Se creó el grupo "Grupo Nuevo".',
                'success'
            );
        });

        // Open again and test save error + search error + close buttons
        mockSearchRecipients.mockRejectedValueOnce(new Error('search err'));
        fireEvent.click(screen.getByRole('button', { name: /Nuevo grupo/i }));
        await waitFor(() => {
            expect(screen.getByText('Sin resultados')).toBeInTheDocument();
        });

        // Submit with whitespace nombre does nothing
        fireEvent.change(screen.getByPlaceholderText(/Comisión Curricular/i), {
            target: { value: '   ' },
        });
        fireEvent.submit(screen.getByRole('button', { name: /Guardar grupo/i }).closest('form')!);
        expect(mockCreateGroup).toHaveBeenCalledTimes(1);

        // Save error with response message
        mockCreateGroup.mockRejectedValueOnce({ response: { data: { message: 'Nombre duplicado' } } });
        fireEvent.change(screen.getByPlaceholderText(/Comisión Curricular/i), {
            target: { value: 'Duplicado' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Guardar grupo/i }));
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith('Error al guardar', 'Nombre duplicado', 'error');
        });

        // Close modal via Cancelar
        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(screen.queryByText('Nuevo grupo de personas')).not.toBeInTheDocument();
    });

    it('edita un grupo existente y elimina con confirmación/cancelación/error', async () => {
        render(<GruposPersonasTab />);
        await waitFor(() => {
            expect(screen.getByText('Comisión Software')).toBeInTheDocument();
        });

        // Edit first group
        const editButtons = screen.getAllByTitle('Editar grupo');
        fireEvent.click(editButtons[0]);
        expect(screen.getByText('Editar grupo de personas')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Comisión Software')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Guardar grupo/i }));
        await waitFor(() => {
            expect(mockUpdateGroup).toHaveBeenCalledWith(1, expect.objectContaining({
                nombre: 'Comisión Software',
                id_carrera: 10,
                miembros_user_ids: [101],
            }));
            expect(mockAddToast).toHaveBeenCalledWith(
                'Grupo actualizado',
                'Se actualizó el grupo "Comisión Software".',
                'success'
            );
        });

        // Open edit on second group (idCarrera null) and close via X
        fireEvent.click(screen.getAllByTitle('Editar grupo')[1]);
        expect(screen.getByText('Editar grupo de personas')).toBeInTheDocument();
        const closeIconBtn = screen.getByText('Editar grupo de personas').parentElement!.querySelector('button')!;
        fireEvent.click(closeIconBtn);
        expect(screen.queryByText('Editar grupo de personas')).not.toBeInTheDocument();

        // Delete cancelled
        mockConfirm.mockResolvedValueOnce(false);
        const deleteButtons = screen.getAllByTitle('Eliminar grupo');
        fireEvent.click(deleteButtons[0]);
        await waitFor(() => {
            expect(mockConfirm).toHaveBeenCalled();
        });
        expect(mockDeleteGroup).not.toHaveBeenCalled();

        // Delete confirmed success
        mockConfirm.mockResolvedValueOnce(true);
        fireEvent.click(deleteButtons[0]);
        await waitFor(() => {
            expect(mockDeleteGroup).toHaveBeenCalledWith(1);
            expect(mockAddToast).toHaveBeenCalledWith(
                'Grupo eliminado',
                'Se eliminó "Comisión Software".',
                'success'
            );
        });

        // Delete confirmed error
        mockConfirm.mockResolvedValueOnce(true);
        mockDeleteGroup.mockRejectedValueOnce(new Error('err'));
        fireEvent.click(deleteButtons[0]);
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith('Error', 'No se pudo eliminar el grupo.', 'error');
        });
    });
});
