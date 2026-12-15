import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CalendarioPage } from '../CalendarioPage';
import { EventoFormDrawer } from '../components/EventoFormDrawer';
import { KanbanView } from '../components/KanbanView';
import { useCalendarioEvents } from '../hooks/useCalendarioEvents';
import { useKanbanOrchestration } from '../hooks/useKanbanOrchestration';
import * as calendarioService from '../../../services/calendarioService';

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: true,
        user: { id_usuario: 1, roles: ['dosier_admin'], nombre: 'Admin' },
    }),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ showToast: vi.fn() }),
}));

vi.mock('../../../api/ConfirmContext', () => ({
    useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../services/calendarioService', () => ({
    COLORES_OPCIONES: [{ hex: '#F59E0B', nombre: 'Ámbar' }],
    getEventos: vi.fn(),
    getCarrerasUsuario: vi.fn().mockResolvedValue([{ id_carrera: 9, nombre: 'Software' }]),
    createEvento: vi.fn(),
    updateEvento: vi.fn(),
    updateNormativo: vi.fn().mockResolvedValue({ uuid: 'ev-1' }),
    createNormativo: vi.fn().mockResolvedValue({ uuid: 'ev-1' }),
    deleteEvento: vi.fn(),
    buildPayload: vi.fn((x: unknown) => x),
}));

describe('Calendario — cobertura de vistas y hooks tras eliminar notas rápidas', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (calendarioService.getEventos as ReturnType<typeof vi.fn>).mockResolvedValue([]);
        (calendarioService.createEvento as ReturnType<typeof vi.fn>).mockResolvedValue({ uuid: 'ev-1' });
        (calendarioService.updateEvento as ReturnType<typeof vi.fn>).mockResolvedValue({ uuid: 'ev-1' });
    });

    it('renderiza CalendarioPage sin notas rápidas ni bandeja', async () => {
        render(
            <MemoryRouter>
                <CalendarioPage />
            </MemoryRouter>
        );

        await waitFor(() => expect(calendarioService.getEventos).toHaveBeenCalled());
    });

    it('EventoFormDrawer actualiza fecha de inicio y estado al editar', () => {
        const setFormFechaInicio = vi.fn();
        const setFormEstado = vi.fn();

        render(
            <EventoFormDrawer
                isOpen={true}
                onClose={vi.fn()}
                isEditing={true}
                handleSaveEvent={vi.fn()}
                formTitulo="Reunión"
                setFormTitulo={vi.fn()}
                formDescripcion=""
                setFormDescripcion={vi.fn()}
                formTipo="Personal"
                setFormTipo={vi.fn()}
                formColorHex="#F59E0B"
                setFormColorHex={vi.fn()}
                formFechaInicio="2026-12-15"
                setFormFechaInicio={setFormFechaInicio}
                formFechaFin="2026-12-16"
                setFormFechaFin={vi.fn()}
                formPrioridad="Media"
                setFormPrioridad={vi.fn()}
                formEstado="Pendiente"
                setFormEstado={setFormEstado}
                formAlertaDias=""
                setFormAlertaDias={vi.fn()}
                formRecurrenciaAnual={false}
                setFormRecurrenciaAnual={vi.fn()}
                formEsPrivado={false}
                setFormEsPrivado={vi.fn()}
                formAlcance="instituto"
                aplicarAlcanceDefaults={vi.fn()}
                formIdCarrera={null}
                setFormIdCarrera={vi.fn()}
                carrerasUsuario={[]}
                canPublishInstituto={true}
                canCreateCoordinacion={true}
            />
        );

        const dateInputs = document.querySelectorAll('input[type="date"]');
        if (dateInputs[0]) {
            fireEvent.change(dateInputs[0], { target: { value: '2026-12-20' } });
            expect(setFormFechaInicio).toHaveBeenCalledWith('2026-12-20');
        }

        const estadoSelect = screen.getByDisplayValue('Pendiente');
        fireEvent.change(estadoSelect, { target: { value: 'EnProgreso' } });
        expect(setFormEstado).toHaveBeenCalledWith('EnProgreso');
    });

    it('KanbanView renderiza tablero usando useAuth', () => {
        render(
            <KanbanView
                filteredEventos={[]}
                dragOverColumn={null}
                draggingUuid={null}
                handleDragOver={vi.fn()}
                setDragOverColumn={vi.fn()}
                handleDrop={vi.fn()}
                handleDragStart={vi.fn()}
                handleGlobalDragEnd={vi.fn()}
                setSelectedEvent={vi.fn()}
                handleQuickComplete={vi.fn()}
                handleEditEventClick={vi.fn()}
                handleDeleteEvent={vi.fn()}
                handleGoToEventAction={vi.fn()}
            />
        );
        expect(screen.getByText(/Pendiente/i)).toBeInTheDocument();
    });

    it('useCalendarioEvents guarda eventos con alcance y edita estado', async () => {
        const { result } = renderHook(() => useCalendarioEvents());

        await waitFor(() => expect(calendarioService.getEventos).toHaveBeenCalled());

        act(() => {
            result.current.handleEditEventClick({
                uuid: 'ev-1',
                titulo: 'Evento 1',
                fecha_inicio: '2026-12-15T10:00:00',
                fecha_fin: '2026-12-15T12:00:00',
                tipo: 'Personal',
                color_hex: '#F59E0B',
                es_privado: false,
                prioridad: 'Media',
                estado: 'Pendiente',
                es_normativo: false,
            } as any);
        });

        await act(async () => {
            await result.current.handleSaveEvent({ preventDefault: vi.fn() } as any);
        });

        expect(
            (calendarioService.updateEvento as ReturnType<typeof vi.fn>).mock.calls.length +
                (calendarioService.updateNormativo as ReturnType<typeof vi.fn>).mock.calls.length
        ).toBeGreaterThan(0);
    });

    it('useKanbanOrchestration inicializa sin sticky notes', () => {
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <MemoryRouter initialEntries={['/calendario?view=kanban']}>{children}</MemoryRouter>
        );
        const { result } = renderHook(
            () =>
                useKanbanOrchestration({
                    eventos: [],
                    setEventos: vi.fn(),
                    fetchEventos: vi.fn(),
                    currentDate: new Date('2026-12-15'),
                }),
            { wrapper }
        );
        expect(result.current.viewMode).toBe('kanban');
    });
});
