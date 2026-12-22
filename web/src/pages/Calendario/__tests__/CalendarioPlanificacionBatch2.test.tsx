import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';

const mockGetCumplimiento = vi.fn();
const mockUpdateEvento = vi.fn();

vi.mock('../../../services/calendarioService', async () => {
    const actual = await vi.importActual<any>('../../../services/calendarioService');
    return {
        ...actual,
        getCumplimientoEvento: (...args: any[]) => mockGetCumplimiento(...args),
        updateEvento: (...args: any[]) => mockUpdateEvento(...args),
    };
});

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: false,
        isCoordCarrera: true,
        isCoordAcad: false,
        isVicerrector: false,
    }),
}));

import { EventoCumplimientoSection } from '../components/EventoCumplimientoSection';
import { EventoAlcanceMenu } from '../components/EventoAlcanceMenu';
import { CalendarioSidebar } from '../components/CalendarioSidebar';
import { EventoDetailDrawer } from '../components/EventoDetailDrawer';
import { KanbanView } from '../components/KanbanView';
import { useKanbanOrchestration } from '../hooks/useKanbanOrchestration';

describe('Calendario — Lote 2 (Planificación, Cumplimiento, Alcance, Sidebar, Drawer y Kanban)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('cubre EventoCumplimientoSection en estados sin plantilla, error, vacío y con detalle completo', async () => {
        const { container, rerender } = render(
            <EventoCumplimientoSection uuidEvento="ev-1" codigoPlantilla={null} />
        );
        expect(container.firstChild).toBeNull();

        mockGetCumplimiento.mockRejectedValueOnce(new Error('network'));
        rerender(<EventoCumplimientoSection uuidEvento="ev-1" codigoPlantilla="PEA_OFICIAL" />);
        await waitFor(() => {
            expect(screen.getByText('No se pudo cargar el estado de cumplimiento.')).toBeInTheDocument();
        });

        mockGetCumplimiento.mockResolvedValueOnce({
            es_vencido: false,
            total_entregados: 0,
            total_en_progreso: 0,
            total_pendientes: 0,
            total_vencidos: 0,
            detalle: [],
        });
        rerender(<EventoCumplimientoSection uuidEvento="ev-2" codigoPlantilla="PEA_OFICIAL" />);
        await waitFor(() => {
            expect(screen.getByText('Sin registros documentales asociados en el período actual.')).toBeInTheDocument();
        });

        mockGetCumplimiento.mockResolvedValueOnce({
            es_vencido: true,
            total_entregados: 1,
            total_en_progreso: 1,
            total_pendientes: 1,
            total_vencidos: 1,
            detalle: [
                { clave: '1', nombre: 'Docente A', subtitulo: 'Software', estado: 'Entregado' },
                { clave: '2', nombre: 'Docente B', subtitulo: 'Software', estado: 'Vencido' },
                { clave: '3', nombre: 'Docente C', subtitulo: 'Software', estado: 'En progreso' },
                { clave: '4', nombre: 'Docente D', subtitulo: null, estado: 'Pendiente' },
            ],
        });
        rerender(<EventoCumplimientoSection uuidEvento="ev-3" codigoPlantilla="PLAN_ANALITICO" />);
        await waitFor(() => {
            expect(screen.getByText('Plazo vencido')).toBeInTheDocument();
            expect(screen.getByText('Docente A')).toBeInTheDocument();
            expect(screen.getByText('Docente B')).toBeInTheDocument();
            expect(screen.getByText('Docente C')).toBeInTheDocument();
            expect(screen.getByText('Docente D')).toBeInTheDocument();
        });
    });

    it('cubre EventoAlcanceMenu con todas las opciones y vacío', () => {
        const onSelect = vi.fn();
        const { container, rerender } = render(
            <EventoAlcanceMenu
                showCarrera={false}
                canCreateCoordinacion={false}
                canPublishInstituto={false}
                canAssignDocentes={false}
                onSelect={onSelect}
            />
        );
        expect(container.firstChild).toBeNull();

        rerender(
            <EventoAlcanceMenu
                showCarrera={true}
                canCreateCoordinacion={true}
                canPublishInstituto={true}
                canAssignDocentes={true}
                onSelect={onSelect}
            />
        );

        fireEvent.click(screen.getByText('Todo el instituto'));
        fireEvent.click(screen.getByText('Coordinadores de carrera'));
        fireEvent.click(screen.getByText('Toda la carrera'));
        fireEvent.click(screen.getByText('Docentes específicos'));
        expect(onSelect).toHaveBeenCalledWith('instituto');
        expect(onSelect).toHaveBeenCalledWith('coordinacion');
        expect(onSelect).toHaveBeenCalledWith('carrera');
        expect(onSelect).toHaveBeenCalledWith('docente');
    });

    it('cubre CalendarioSidebar con fechas hoy, próximos <=5 días y >5 días', () => {
        const onSelect = vi.fn();
        const hoy = new Date();
        const en3 = addDays(hoy, 3);
        const en12 = addDays(hoy, 12);

        render(
            <CalendarioSidebar
                setSelectedEvent={onSelect}
                proximosEventos={[
                    {
                        title: 'Hoy Ev',
                        start: hoy,
                        end: hoy,
                        resource: { uuid: 'u-hoy', titulo: 'Hoy Ev', color_hex: '#0070f3', nombre_plantilla: 'PEA' } as any,
                    },
                    {
                        title: 'En 3d Ev',
                        start: en3,
                        end: en3,
                        resource: { uuid: 'u-3d', titulo: 'En 3d Ev', color_hex: '#10B981' } as any,
                    },
                    {
                        title: 'Lejano Ev',
                        start: en12,
                        end: en12,
                        resource: { uuid: 'u-12d', titulo: 'Lejano Ev' } as any,
                    },
                ]}
            />
        );

        expect(screen.getByText(/Hoy · PEA/)).toBeInTheDocument();
        expect(screen.getByText(/En 3d ·/)).toBeInTheDocument();
        fireEvent.click(screen.getByText('Lejano Ev'));
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'u-12d' }));
    });

    it('cubre EventoDetailDrawer con destinatarios, desglose a docentes y seguimiento documental', async () => {
        mockGetCumplimiento.mockResolvedValue({
            es_vencido: false,
            total_entregados: 1,
            total_en_progreso: 0,
            total_pendientes: 0,
            total_vencidos: 0,
            detalle: [],
        });
        const onDesglose = vi.fn();
        const onAction = vi.fn();

        const ev: any = {
            uuid: 'ev-coord-1',
            titulo: 'Entrega PEA 2026',
            descripcion: 'Plazo para coordinadores',
            tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
            categoria_global: 'Coordinacion',
            alcance: 'COORDINACION',
            codigo_plantilla: 'PEA_OFICIAL',
            nombre_plantilla: 'PEA Oficial',
            fecha_inicio: '2026-06-01',
            fecha_fin: '2026-06-15',
            es_todo_el_dia: true,
            es_privado: false,
            prioridad: 'Alta',
            estado: 'Pendiente',
            alerta_dias: 3,
            puede_gestionar: false,
            puede_desglosar: true,
            url_accion: '/documentacion',
            destinatarios: [
                { nombre_carrera: 'Software' },
                { nombre_docente: 'Ing. Ana Pérez' },
            ],
        };

        render(
            <EventoDetailDrawer
                selectedEvent={ev}
                setSelectedEvent={vi.fn()}
                handleEditEventClick={vi.fn()}
                handleDeleteEvent={vi.fn()}
                handleGoToEventAction={onAction}
                handleOpenDesglose={onDesglose}
            />
        );

        expect(screen.getByText(/Software · Ing\. Ana Pérez/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Asignar fecha a mis docentes' }));
        expect(onDesglose).toHaveBeenCalledWith(ev);

        fireEvent.click(screen.getByRole('button', { name: 'Ir al documento' }));
        expect(onAction).toHaveBeenCalledWith(ev);
    });

    it('cubre KanbanView con eventos DOCENTE, DOCUMENTO_ACTIVIDAD, COORDINACION e INSTITUTO y filtro de alcance', () => {
        const hoy = new Date('2026-06-10T12:00:00');
        const eventos: any[] = [
            {
                title: 'Docente Task',
                start: hoy,
                end: hoy,
                resource: {
                    uuid: 'k-doc',
                    titulo: 'Docente Task',
                    alcance: 'DOCENTE',
                    tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                    estado: 'Pendiente',
                    prioridad: 'Alta',
                    fecha_inicio: '2026-06-10',
                    es_privado: false,
                    puede_gestionar: true,
                },
            },
            {
                title: 'Actividad Doc',
                start: hoy,
                end: hoy,
                resource: {
                    uuid: 'k-act',
                    titulo: 'Actividad Doc',
                    tipo_entidad_origen: 'DOCUMENTO_ACTIVIDAD',
                    estado: 'EnProgreso',
                    prioridad: 'Media',
                    fecha_inicio: '2026-06-10',
                    es_privado: false,
                },
            },
            {
                title: 'Institucional Ev',
                start: hoy,
                end: hoy,
                resource: {
                    uuid: 'k-inst',
                    titulo: 'Institucional Ev',
                    alcance: 'INSTITUTO',
                    tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                    estado: 'Completado',
                    prioridad: 'Baja',
                    fecha_inicio: '2026-06-10',
                    es_privado: false,
                },
            },
        ];

        render(
            <KanbanView
                filteredEventos={eventos}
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
                hasCarreras={true}
                canCreateCoordinacion={true}
                canPublishInstituto={true}
            />
        );

        expect(screen.getByText('Docente Task')).toBeInTheDocument();
        expect(screen.getByText('Actividad Doc')).toBeInTheDocument();
        expect(screen.getByText('Institucional Ev')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Toda la carrera/i }));
        expect(screen.getByText('Docente Task')).toBeInTheDocument();
    });

    it('cubre useKanbanOrchestration mapeo de destinatarios al soltar tarjeta', async () => {
        mockUpdateEvento.mockResolvedValue({});
        const setEventos = vi.fn();
        const fetchEventos = vi.fn();
        const ev = {
            title: 'Con destinatarios',
            start: new Date('2026-06-10'),
            end: new Date('2026-06-12'),
            resource: {
                uuid: 'ev-dest-1',
                titulo: 'Con destinatarios',
                descripcion: 'Desc',
                subcategoria: 'Tarea',
                fecha_inicio: '2026-06-10',
                fecha_fin: '2026-06-12',
                es_todo_el_dia: true,
                color_hex: '#0070f3',
                es_privado: false,
                prioridad: 'Alta',
                estado: 'Pendiente',
                alerta_dias: 2,
                recurrencia_anual: false,
                tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                puede_gestionar: true,
                alcance: 'DOCENTE',
                destinatarios: [{ id_carrera: 9, id_docente_sigafi: '1700', fecha_limite_propia: '2026-06-12' }],
            },
        } as any;

        const { result } = renderHook(
            () =>
                useKanbanOrchestration({
                    eventos: [ev],
                    setEventos,
                    fetchEventos,
                    currentDate: new Date('2026-06-10'),
                }),
            {
                wrapper: ({ children }: { children: React.ReactNode }) => (
                    <MemoryRouter initialEntries={['/calendario?view=kanban']}>{children}</MemoryRouter>
                ),
            }
        );

        const fakeEvent = {
            preventDefault: vi.fn(),
            dataTransfer: { getData: () => 'ev-dest-1' },
        } as any;

        act(() => {
            result.current.handleDrop(fakeEvent, 'Completado');
        });

        await waitFor(() => {
            expect(mockUpdateEvento).toHaveBeenCalledWith(
                'ev-dest-1',
                expect.objectContaining({
                    estado: 'Completado',
                    destinatarios: [{ id_carrera: 9, id_docente_sigafi: '1700', fecha_limite_propia: '2026-06-12' }],
                })
            );
        });
    });
});
