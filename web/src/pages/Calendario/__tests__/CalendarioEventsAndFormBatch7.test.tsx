import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook, act } from '@testing-library/react';
import { format, addDays } from 'date-fns';

const mockNavigate = vi.fn();
const mockShowToast = vi.fn();
const mockConfirm = vi.fn();
const mockGetCatalogo = vi.fn();
const mockGetCarreras = vi.fn();
const mockGetEventos = vi.fn();
const mockCreateEvento = vi.fn();
const mockUpdateEvento = vi.fn();
const mockDeleteEvento = vi.fn();
const mockDesglosar = vi.fn();

vi.mock('react-router-dom', () => ({
    useNavigate: () => mockNavigate,
}));

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: false,
        isVicerrector: false,
        isCoordAcad: true,
        isCoordCarrera: true,
        user: { id_usuario: 10 },
    }),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ showToast: mockShowToast, addToast: vi.fn() }),
}));

vi.mock('../../../api/ConfirmContext', () => ({
    useConfirm: () => mockConfirm,
}));

vi.mock('../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../services/calendarioService', async () => {
    const actual = await vi.importActual<any>('../../../services/calendarioService');
    return {
        ...actual,
        getCatalogoPlanificacion: (...args: any[]) => mockGetCatalogo(...args),
        getCarrerasUsuario: (...args: any[]) => mockGetCarreras(...args),
        getEventos: (...args: any[]) => mockGetEventos(...args),
        createEvento: (...args: any[]) => mockCreateEvento(...args),
        updateEvento: (...args: any[]) => mockUpdateEvento(...args),
        deleteEvento: (...args: any[]) => mockDeleteEvento(...args),
        desglosarEvento: (...args: any[]) => mockDesglosar(...args),
    };
});

import { useCalendarioEvents } from '../hooks/useCalendarioEvents';
import { EventoFormDrawer } from '../components/EventoFormDrawer';

describe('Calendario — Lote 7 (useCalendarioEvents y EventoFormDrawer)', () => {
    const hoyStr = format(new Date(), 'yyyy-MM-dd');
    const mananaStr = format(addDays(new Date(), 1), 'yyyy-MM-dd');

    beforeEach(() => {
        vi.clearAllMocks();
        mockConfirm.mockResolvedValue(true);
        mockGetCatalogo.mockResolvedValue({
            id_periodo_activo: 'OCT2026',
            nombre_periodo_activo: 'Octubre 2026',
            carreras: [
                { id_carrera: 9, nombre: 'Software' },
                { id_carrera: 10, nombre: 'Redes' },
            ],
            plantillas: [
                { codigo: 'PEA_OFICIAL', nombre: 'PEA Oficial' },
                { codigo: 'PLAN_ANALITICO', nombre: 'Plan Analítico' },
            ],
            docentes: [
                { id_sigafi: '17001', nombre: 'Ing. Ana Pérez', id_carrera: 9 },
                { id_sigafi: '17002', nombre: 'Ing. Luis Gómez', id_carrera: 9 },
                { id_sigafi: '17003', nombre: 'Ing. Carla Ruiz', id_carrera: 10 },
            ],
        });
        mockGetEventos.mockResolvedValue([
            {
                uuid: 'ev-1',
                titulo: 'Entrega PEA',
                descripcion: 'Plazo oficial',
                tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                categoria_global: 'Coordinacion',
                subcategoria: 'Coordinacion',
                fecha_inicio: hoyStr,
                fecha_fin: mananaStr,
                es_todo_el_dia: true,
                es_privado: false,
                prioridad: 'Alta',
                estado: 'Pendiente',
                alcance: 'COORDINACION',
                codigo_plantilla: 'PEA_OFICIAL',
                puede_gestionar: true,
                destinatarios: [{ id_carrera: 9, id_docente_sigafi: null, fecha_limite_propia: null }],
            },
            {
                uuid: 'ev-2',
                titulo: 'Hito Completado',
                descripcion: '',
                tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                categoria_global: 'Normativo',
                subcategoria: 'Normativo',
                fecha_inicio: hoyStr,
                fecha_fin: hoyStr,
                es_todo_el_dia: true,
                es_privado: false,
                prioridad: 'Baja',
                estado: 'Completado',
                alcance: 'INSTITUTO',
                puede_gestionar: false,
            },
            {
                uuid: 'ev-act',
                titulo: 'Actividad PEA Ignorada',
                tipo_entidad_origen: 'DOCUMENTO_ACTIVIDAD',
                fecha_inicio: hoyStr,
            },
        ]);
        mockUpdateEvento.mockResolvedValue({});
        mockCreateEvento.mockResolvedValue({});
        mockDesglosar.mockResolvedValue({ uuid: 'hijo-1' });
    });

    it('cubre useCalendarioEvents: carga, alcances, desglose, slot, quickComplete+undo, moveOrResize, estilos y navegación', async () => {
        const { result } = renderHook(() => useCalendarioEvents());

        await waitFor(() => {
            expect(result.current.carrerasUsuario).toHaveLength(2);
            expect(result.current.filteredEventos).toHaveLength(2);
        });

        // Probar alcances de creación
        act(() => result.current.handleNewEventClick('instituto'));
        expect(result.current.formAlcance).toBe('instituto');
        act(() => result.current.handleNewEventClick('carrera'));
        expect(result.current.formAlcance).toBe('carrera');
        act(() => result.current.handleNewEventClick('docente'));
        expect(result.current.formAlcance).toBe('docente');
        act(() => result.current.handleNewEventClick('coordinacion'));
        expect(result.current.formAlcance).toBe('coordinacion');

        // Desglose desde padre
        const evPadre = result.current.filteredEventos[0].resource;
        act(() => result.current.handleOpenDesglose(evPadre));
        expect(result.current.formParentContext?.uuid).toBe('ev-1');
        expect(result.current.isFormOpen).toBe(true);

        // Slot selection -> menú contextual -> selección de alcance
        act(() => {
            result.current.handleSelectSlot({
                start: new Date(2026, 5, 10),
                end: new Date(2026, 5, 12),
                slots: [],
                action: 'select',
                box: { x: 100, y: 120, clientX: 100, clientY: 120 },
            } as any);
        });
        expect(result.current.slotMenuState).not.toBeNull();
        act(() => result.current.handleSelectSlotAlcance('docente'));
        expect(result.current.slotMenuState).toBeNull();
        expect(result.current.formAlcance).toBe('docente');

        // Quick complete + undo
        await act(async () => {
            await result.current.handleQuickComplete(evPadre);
        });
        expect(mockUpdateEvento).toHaveBeenCalledWith('ev-1', expect.objectContaining({ estado: 'Completado' }));
        const toastCall = mockShowToast.mock.calls.find(c => c[0]?.title === 'Evento completado');
        if (toastCall?.[0]?.onUndo) {
            await act(async () => {
                await toastCall[0].onUndo();
            });
            expect(mockUpdateEvento).toHaveBeenCalledWith('ev-1', expect.objectContaining({ estado: 'Pendiente' }));
        }

        // Move / Resize éxito y error
        await act(async () => {
            await result.current.handleEventDrop({
                event: result.current.filteredEventos[0],
                start: new Date(2026, 5, 15),
                end: new Date(2026, 5, 16),
            });
        });
        mockUpdateEvento.mockRejectedValueOnce(new Error('Fecha excede techo'));
        await act(async () => {
            await result.current.handleEventResize({
                event: result.current.filteredEventos[0],
                start: new Date(2026, 5, 20),
                end: new Date(2026, 5, 22),
            });
        });
        expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo reprogramar' }));

        // Estilos y navegación
        const style1 = result.current.eventStyleGetter(result.current.filteredEventos[0]);
        const style2 = result.current.eventStyleGetter(result.current.filteredEventos[1]);
        expect(style1.className).toBe('rbc-event-spacious');
        expect(style2.style.textDecoration).toBe('line-through');
        expect(result.current.isDraggable(result.current.filteredEventos[0])).toBe(true);
        expect(result.current.isDraggable(result.current.filteredEventos[1])).toBe(false);

        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
        act(() => result.current.handleGoToEventAction({ ...evPadre, url_accion: 'https://istpet.edu.ec' }));
        expect(openSpy).toHaveBeenCalledWith('https://istpet.edu.ec', '_blank');
        act(() => result.current.handleGoToEventAction({ ...evPadre, url_accion: '/documentacion' }));
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion');
        openSpy.mockRestore();
    });

    it('cubre EventoFormDrawer en modos coordinacion (carreras), docente (buscador/toggle) y desglose', () => {
        const setTitulo = vi.fn();
        const setCodigoPlantilla = vi.fn();
        const setDestCarreras = vi.fn();
        const setDestDocentes = vi.fn();
        const aplicarAlcance = vi.fn();

        const baseProps: any = {
            isOpen: true,
            onClose: vi.fn(),
            isEditing: false,
            canPublishInstituto: true,
            canCreateCoordinacion: true,
            canAssignDocentes: true,
            carrerasUsuario: [
                { id_carrera: 9, nombre: 'Software' },
                { id_carrera: 10, nombre: 'Redes' },
            ],
            plantillasCatalogo: [{ codigo: 'PEA_OFICIAL', nombre: 'PEA Oficial' }],
            docentesCatalogo: [
                { id_sigafi: '17001', nombre: 'Ing. Ana Pérez', id_carrera: 9 },
                { id_sigafi: '17002', nombre: 'Ing. Luis Gómez', id_carrera: 9 },
            ],
            formAlcance: 'coordinacion',
            aplicarAlcanceDefaults: aplicarAlcance,
            formTitulo: '',
            setFormTitulo: setTitulo,
            formDescripcion: '',
            setFormDescripcion: vi.fn(),
            formTipo: 'Coordinacion',
            setFormTipo: vi.fn(),
            formFechaInicio: '2026-06-01',
            setFormFechaInicio: vi.fn(),
            formFechaFin: '2026-06-10',
            setFormFechaFin: vi.fn(),
            formEsTodoElDia: true,
            setFormEsTodoElDia: vi.fn(),
            formColorHex: '#F59E0B',
            setFormColorHex: vi.fn(),
            formPrioridad: 'Alta',
            setFormPrioridad: vi.fn(),
            formEstado: 'Pendiente',
            setFormEstado: vi.fn(),
            formAlertaDias: 3,
            setFormAlertaDias: vi.fn(),
            formRecurrenciaAnual: false,
            setFormRecurrenciaAnual: vi.fn(),
            formIdCarrera: 9,
            setFormIdCarrera: vi.fn(),
            formCodigoPlantilla: '',
            setFormCodigoPlantilla: setCodigoPlantilla,
            formDestinatarioCarreras: [9],
            setFormDestinatarioCarreras: setDestCarreras,
            formDestinatarioDocentes: [],
            setFormDestinatarioDocentes: setDestDocentes,
            formParentContext: null,
            handleSaveEvent: vi.fn((e: any) => e.preventDefault()),
            loading: false,
        };

        const { rerender } = render(<EventoFormDrawer {...baseProps} />);

        // Seleccionar plantilla autocompleta título
        const tplSelect = screen.getByDisplayValue('Ninguno (reunión, hito o actividad general)');
        fireEvent.change(tplSelect, { target: { value: 'PEA_OFICIAL' } });
        expect(setCodigoPlantilla).toHaveBeenCalledWith('PEA_OFICIAL');
        expect(setTitulo).toHaveBeenCalledWith('Entrega: PEA Oficial');

        // Cambiar alcances
        fireEvent.click(screen.getByRole('button', { name: 'Todo el instituto' }));
        expect(aplicarAlcance).toHaveBeenCalledWith('instituto');
        fireEvent.click(screen.getByRole('button', { name: 'Toda la carrera' }));
        expect(aplicarAlcance).toHaveBeenCalledWith('carrera');
        fireEvent.click(screen.getByRole('button', { name: 'Docentes específicos' }));
        expect(aplicarAlcance).toHaveBeenCalledWith('docente');

        // Toggle carreras destinatarias
        fireEvent.click(screen.getByText('Software'));
        expect(setDestCarreras).toHaveBeenCalledWith([]);
        fireEvent.click(screen.getByText('Redes'));
        expect(setDestCarreras).toHaveBeenCalledWith([9, 10]);

        // Modo docente con búsqueda y toggle
        rerender(<EventoFormDrawer {...baseProps} formAlcance="docente" formDestinatarioDocentes={['17001']} />);
        fireEvent.click(screen.getByText('Ing. Ana Pérez'));
        expect(setDestDocentes).toHaveBeenCalledWith([]);
        fireEvent.click(screen.getByText('Ing. Luis Gómez'));
        expect(setDestDocentes).toHaveBeenCalledWith(['17001', '17002']);

        // Modo desglose con techo en cascada
        rerender(
            <EventoFormDrawer
                {...baseProps}
                formAlcance="carrera"
                formParentContext={{
                    id: 1,
                    uuid: 'p-1',
                    titulo: 'Plazo Superior PEA',
                    fechaTecho: '2026-06-20',
                }}
            />
        );
        expect(screen.getByText('Asignar fecha a docentes')).toBeInTheDocument();
        expect(screen.getByText('Plazo Superior PEA')).toBeInTheDocument();
        expect(screen.getByText('2026-06-20')).toBeInTheDocument();
    });
});
