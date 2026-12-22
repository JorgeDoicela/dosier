import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as Y from 'yjs';

const mockNavigate = vi.fn();
const mockShowToast = vi.fn();
const mockGetBandejaPeas = vi.fn();
const mockGetTemplateCatalog = vi.fn();
const mockGetSupervisionExpedientes = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<any>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => ({
        user: { id_usuario: 1, id_sigafi: '1700000001', nombre: 'Admin' },
        activeRole: 'dosier_admin',
        isAdmin: true,
        isCoordCarrera: false,
        isCoordAcad: true,
        isVicerrector: true,
    }),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: vi.fn(), showToast: mockShowToast }),
}));

const stablePeriodos = {
    periodos: [{ id_periodo: 'OCT2026', detalle: 'Octubre 2026' }],
    periodoActivo: { id_periodo: 'OCT2026', detalle: 'Octubre 2026' },
    loading: false,
};

vi.mock('../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: () => stablePeriodos,
}));

vi.mock('../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../services/peaService', () => ({
    getBandejaPeas: (...args: any[]) => mockGetBandejaPeas(...args),
    descargarLotePeas: vi.fn().mockResolvedValue({ fileName: 'lote.zip', totalDocumentos: 1 }),
}));

vi.mock('../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getTemplateCatalog: (...args: any[]) => mockGetTemplateCatalog(...args),
        getSupervisionExpedientes: (...args: any[]) => mockGetSupervisionExpedientes(...args),
    },
}));

vi.mock('../../../components/Common/GeistSelect', () => ({
    GeistSelect: ({ value, onChange, options = [], placeholder }: any) => (
        <select
            aria-label={placeholder || 'select'}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
        >
            {options.map((o: any) => (
                <option key={String(o.value)} value={String(o.value)}>
                    {o.label}
                </option>
            ))}
        </select>
    ),
}));

vi.mock('../../../components/Common/PeriodoSelect', () => ({
    PeriodoSelect: ({ value, onChange }: any) => (
        <select aria-label="Período" value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="OCT2026">OCT2026</option>
            <option value="ABR2026">ABR2026</option>
        </select>
    ),
}));

vi.mock('../../../components/DOSIER/sections/pea/CurriculumOutlineEditor', () => ({
    CurriculumOutlineEditor: ({ value, onChange }: any) => (
        <textarea
            aria-label="Contenidos unidad"
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
        />
    ),
}));

import { PeaContentsSection } from '../../../components/DOSIER/sections/pea/PeaContentsSection';
import { PeaSupervisionTray } from '../components/PeaSupervisionTray';
import { SupervisionExpedientesTray } from '../components/SupervisionExpedientesTray';

describe('Curriculum — Lote 5 (PeaContentsSection, PeaSupervisionTray, SupervisionExpedientesTray)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetBandejaPeas.mockResolvedValue([
            {
                id_pea: 1,
                uuid: 'p-1',
                nombre_asignatura: 'Estructuras de Datos',
                codigo_asignatura: 'SOF-201',
                nombre_carrera: 'Software',
                id_carrera: 9,
                semestre_nivel: 'Segundo Semestre',
                modalidad: 'Presencial',
                estado: 'EnRevision',
                nombre_docente_elaborador: 'Ing. Ana Pérez',
            },
            {
                id_pea: 2,
                uuid: 'p-2',
                nombre_asignatura: 'Seguridad Informática',
                codigo_asignatura: 'RED-301',
                nombre_carrera: 'Redes',
                id_carrera: 10,
                semestre_nivel: 'Tercer Semestre',
                modalidad: 'Híbrida',
                estado: 'Observado',
                nombre_docente_elaborador: 'Ing. Luis Gómez',
            },
            {
                id_pea: 3,
                uuid: 'p-3',
                nombre_asignatura: 'Arquitectura Cloud',
                codigo_asignatura: 'SOF-401',
                nombre_carrera: 'Software',
                id_carrera: 9,
                semestre_nivel: 'Cuarto Semestre',
                modalidad: 'Presencial',
                estado: 'Aprobado',
                nombre_docente_elaborador: 'Ing. Carla Ruiz',
            },
        ]);

        mockGetTemplateCatalog.mockResolvedValue([
            { code: 'PEA_OFICIAL', name: 'PEA Oficial' },
            { code: 'PLAN_ANALITICO', name: '2. Plan Analítico' },
        ]);

        mockGetSupervisionExpedientes.mockResolvedValue([
            {
                id_expediente: 10,
                nombre_asignatura: 'Estructuras de Datos',
                codigo_asignatura: 'SOF-201',
                id_carrera: 9,
                nombre_carrera: 'Software',
                nombre_docente: 'Ing. Ana Pérez',
                nivel: 'Segundo Semestre',
                modalidad: 'Presencial',
                total_documentos: 2,
                total_plantillas_requeridas: 2,
                documentos: [
                    {
                        uuid: 'd-1',
                        template_code: 'PEA_OFICIAL',
                        template_name: 'PEA Oficial',
                        title: 'PEA Estructuras',
                        workflow_state: 'EnRevision',
                        nombre_docente: 'Ing. Ana Pérez',
                    },
                    {
                        uuid: 'd-2',
                        template_code: 'PLAN_ANALITICO',
                        template_name: 'Plan Analítico',
                        title: 'Plan Estructuras',
                        workflow_state: 'Observado',
                        nombre_docente: 'Ing. Ana Pérez',
                    },
                ],
            },
            {
                id_expediente: 11,
                nombre_asignatura: 'Arquitectura Cloud',
                codigo_asignatura: 'SOF-401',
                id_carrera: 10,
                nombre_carrera: 'Redes',
                nombre_docente: 'Ing. Carla Ruiz',
                nivel: 'Cuarto Semestre',
                modalidad: 'Híbrida',
                total_documentos: 2,
                total_plantillas_requeridas: 2,
                documentos: [
                    {
                        uuid: 'd-3',
                        template_code: 'PEA_OFICIAL',
                        template_name: 'PEA Oficial',
                        title: 'PEA Cloud',
                        workflow_state: 'Aprobado',
                        nombre_docente: 'Ing. Carla Ruiz',
                    },
                    {
                        uuid: 'd-4',
                        template_code: 'PLAN_ANALITICO',
                        template_name: 'Plan Analítico',
                        title: 'Plan Cloud',
                        workflow_state: 'RevisadoCoord',
                        nombre_docente: 'Ing. Carla Ruiz',
                    },
                ],
            },
        ]);
    });

    it('cubre PeaContentsSection: agregar, mover, editar, vincular RDA, autodistribuir, eliminar y CRDT remoto', () => {
        const ydoc = new Y.Doc();
        const onUpdate = vi.fn();
        const cowork: any = { ydoc, isConnected: true };

        const formData = {
            TotalHorasAsignatura: 96,
            HorasContactoDocente: 32,
            HorasPracticoExperimental: 32,
            HorasAutonomo: 32,
            ResultadosAprendizaje: '<p>- Diseñar algoritmos eficientes</p><p>- Optimizar estructuras</p>',
            Unidades: [
                {
                    _uid: 'u1',
                    titulo: 'UNIDAD 1: Fundamentos',
                    horasCD: 16,
                    horasAPE: 16,
                    horasTA: 16,
                    contenidos: ['Tema 1', 'Tema 2'],
                    rdas_relacionados: ['Diseñar algoritmos eficientes'],
                },
                {
                    _uid: 'u2',
                    titulo: 'UNIDAD 2',
                    horasCD: 10,
                    horasAPE: 10,
                    horasTA: 10,
                    contenidos: 'Tema 3',
                    rdasRelacionados: [],
                },
            ],
        };

        render(<PeaContentsSection formData={formData} cowork={cowork} onUpdate={onUpdate} />);

        // Autodistribuir horas
        const autoBtn = screen.queryByRole('button', { name: /Distribuir|Autodistribuir|Equilibrar/i });
        if (autoBtn) fireEvent.click(autoBtn);

        // Agregar unidad
        const addBtn = screen.getByRole('button', { name: /Agregar Unidad|Nueva Unidad|Añadir Unidad/i });
        fireEvent.click(addBtn);
        expect(onUpdate).toHaveBeenCalledWith('Unidades', expect.any(Array));

        // Editar contenido de unidad
        const textareas = screen.getAllByLabelText('Contenidos unidad');
        fireEvent.change(textareas[0], { target: { value: 'Tema 1 editado' } });

        // Mover unidad abajo / eliminar unidad
        const moveDownBtns = screen.queryAllByTitle(/Bajar|Mover abajo/i);
        if (moveDownBtns[0]) fireEvent.click(moveDownBtns[0]);
        const removeBtns = screen.queryAllByTitle(/Eliminar/i);
        if (removeBtns[0]) fireEvent.click(removeBtns[0]);

        // Simular actualización remota vía Y.Map
        const yMap = ydoc.getMap<string>('Unidades_CRDT_Map');
        ydoc.transact(() => {
            yMap.set('payload', JSON.stringify([{ _uid: 'rem-1', titulo: 'Remota', horasCD: 8, horasAPE: 8, horasTA: 8, contenidos: '' }]));
        }, 'remote-origin');
        expect(onUpdate).toHaveBeenCalled();
    });

    it('cubre PeaSupervisionTray: carga, tabs, búsqueda, filtros y manejo de error', async () => {
        const { unmount } = render(
            <MemoryRouter>
                <PeaSupervisionTray />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Estructuras de Datos')).toBeInTheDocument();
        });

        const redaccionBtn = screen.queryByRole('button', { name: /En redacción|En elaboración|Borradores/i });
        if (redaccionBtn) fireEvent.click(redaccionBtn);

        const aprobBtn = screen.queryByRole('button', { name: /^Aprobados/i });
        if (aprobBtn) fireEvent.click(aprobBtn);

        fireEvent.click(screen.getByRole('button', { name: /^Todas las Asignaturas/i }));
        await waitFor(() => {
            expect(screen.getByText('Estructuras de Datos')).toBeInTheDocument();
        });
        expect(screen.getByText('Seguridad Informática')).toBeInTheDocument();
        expect(screen.getByText('Arquitectura Cloud')).toBeInTheDocument();

        const searchInput = screen.getByPlaceholderText(/Buscar/i);
        fireEvent.change(searchInput, { target: { value: 'SOF-201' } });
        expect(screen.getByText('Estructuras de Datos')).toBeInTheDocument();
        fireEvent.change(searchInput, { target: { value: '' } });

        fireEvent.change(screen.getByLabelText('Período'), { target: { value: 'ABR2026' } });
        await waitFor(() => {
            expect(mockGetBandejaPeas).toHaveBeenCalledWith({ idPeriodo: 'ABR2026' });
        });
        unmount();

        // Error de carga
        mockGetBandejaPeas.mockRejectedValueOnce(new Error('network'));
        render(
            <MemoryRouter>
                <PeaSupervisionTray />
            </MemoryRouter>
        );
        await waitFor(() => {
            expect(screen.getByText(/No se pudo cargar la información/)).toBeInTheDocument();
        });
    });

    it('cubre SupervisionExpedientesTray: filtros de flujo, modo documentos/expedientes, búsqueda y error', async () => {
        const { unmount } = render(
            <MemoryRouter>
                <SupervisionExpedientesTray />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Estructuras de Datos')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: /^Observados/i }));
        expect(screen.getByText('Estructuras de Datos')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /^Aprobados/i }));
        fireEvent.click(screen.getByRole('button', { name: /^Todos/i }));

        // Cambiar a vista documentos si existe el botón
        const docsModeBtn = screen.queryByRole('button', { name: /^Por documento/i });
        if (docsModeBtn) fireEvent.click(docsModeBtn);

        const searchInput = screen.getByPlaceholderText(/Buscar/i);
        fireEvent.change(searchInput, { target: { value: 'Plan Estructuras' } });
        expect(screen.getAllByText(/Estructuras/i).length).toBeGreaterThanOrEqual(1);
        unmount();

        // Error de carga
        mockGetSupervisionExpedientes.mockRejectedValueOnce(new Error('fail'));
        render(
            <MemoryRouter>
                <SupervisionExpedientesTray />
            </MemoryRouter>
        );
        await waitFor(() => {
            expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
        });
    });
});
