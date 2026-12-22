import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockNavigate = vi.fn();
const mockAddToast = vi.fn();
const mockGetBandejaPeas = vi.fn();
const mockCambiarEstadoPea = vi.fn();
const mockAgregarObservacionPea = vi.fn();
const mockDescargarDossier = vi.fn();
const mockGetDocenteCarreras = vi.fn();
const mockGetCarrerasInst = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<any>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../api/AuthContext', () => ({
    useAuth: () => ({
        user: {
            id_usuario: 10,
            id_sigafi: '1700000001',
            nombre: 'Coordinador Demo',
            roles: ['dosier_coord_carrera', 'dosier_coord_acad', 'dosier_vicerrector'],
        },
        isAdmin: false,
        isCoordCarrera: true,
        isCoordAcad: true,
        isVicerrector: true,
    }),
}));

vi.mock('../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: mockAddToast }),
}));

vi.mock('../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: () => ({
        periodos: [{ id_periodo: 'OCT2026', detalle: 'Octubre 2026' }],
        periodoActivo: { id_periodo: 'OCT2026', detalle: 'Octubre 2026' },
        loading: false,
    }),
}));

vi.mock('../../../hooks/useRealtimeSync', () => ({
    useRealtimeSync: vi.fn(),
}));

vi.mock('../../../services/peaService', () => ({
    getBandejaPeas: (...args: any[]) => mockGetBandejaPeas(...args),
    cambiarEstadoPea: (...args: any[]) => mockCambiarEstadoPea(...args),
    agregarObservacionPea: (...args: any[]) => mockAgregarObservacionPea(...args),
    descargarDossierInstitucionalPdf: (...args: any[]) => mockDescargarDossier(...args),
    descargarLotePeas: vi.fn().mockResolvedValue({ fileName: 'lote.zip', totalDocumentos: 2 }),
}));

vi.mock('../../../services/curriculumProjectService', () => ({
    curriculumProjectService: {
        getDocenteCarreras: (...args: any[]) => mockGetDocenteCarreras(...args),
        getCarrerasInstitucionales: (...args: any[]) => mockGetCarrerasInst(...args),
    },
}));

vi.mock('../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getPortfolioAnalytics: vi.fn().mockResolvedValue([]),
        getPortfolioTray: vi.fn().mockResolvedValue([]),
    },
}));

vi.mock('../../../services/calendarioService', async () => {
    const actual = await vi.importActual<any>('../../../services/calendarioService');
    return {
        ...actual,
        getEventos: vi.fn().mockResolvedValue([]),
    };
});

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

vi.mock('../Roles/Modals/ObservacionesDisciplinarModal', () => ({
    ObservacionesDisciplinarModal: ({ isOpen }: any) => (isOpen ? <div data-testid="obs-modal" /> : null),
}));
vi.mock('../Roles/Modals/RecordatorioDocentesModal', () => ({
    RecordatorioDocentesModal: ({ isOpen }: any) => (isOpen ? <div data-testid="rec-modal" /> : null),
}));
vi.mock('../Roles/Modals/AuditoriaCacesModal', () => ({
    AuditoriaCacesModal: ({ isOpen }: any) => (isOpen ? <div data-testid="aud-modal" /> : null),
}));
vi.mock('../Roles/Modals/LegalizacionFirmaModal', () => ({
    LegalizacionFirmaModal: ({ isOpen }: any) => (isOpen ? <div data-testid="firma-modal" /> : null),
}));

import { DocenteActividadesPanel, getAvanceDetalle } from '../Roles/Components/DocenteActividadesPanel';
import { CoordCarreraDashboard } from '../Roles/CoordCarreraDashboard';
import { CoordAcadDashboard } from '../Roles/CoordAcadDashboard';
import { VicerrectorDashboard } from '../Roles/VicerrectorDashboard';

const samplePeas: any[] = [
    {
        id_pea: 1,
        uuid: 'pea-u1',
        nombre_asignatura: 'Algoritmos',
        nombre_carrera: 'Software',
        id_carrera: 9,
        nombre_nivel: 'Primer Semestre',
        id_nivel: 1,
        paralelo: 'A',
        modalidad: 'Presencial',
        estado: 'EnRevision',
        docente_nombre: 'Ing. Ana Pérez',
        id_docente_sigafi: '1700000001',
        fecha_actualizacion: '2026-06-01T10:00:00Z',
    },
    {
        id_pea: 2,
        uuid: 'pea-u2',
        nombre_asignatura: 'Base de Datos',
        nombre_carrera: 'Software',
        id_carrera: 9,
        nombre_nivel: 'Segundo Semestre',
        id_nivel: 2,
        paralelo: 'B',
        modalidad: 'Híbrida',
        estado: 'RevisadoCoord',
        docente_nombre: 'Ing. Luis Gómez',
        id_docente_sigafi: '1700000002',
        fecha_actualizacion: '2026-06-02T10:00:00Z',
    },
    {
        id_pea: 3,
        uuid: 'pea-u3',
        nombre_asignatura: 'Redes I',
        nombre_carrera: 'Redes',
        id_carrera: 10,
        nombre_nivel: 'Tercer Semestre',
        id_nivel: 3,
        paralelo: 'A',
        modalidad: 'Presencial',
        estado: 'RevisadoAcad',
        docente_nombre: 'Ing. Carla Ruiz',
        id_docente_sigafi: '1700000003',
        fecha_actualizacion: '2026-06-03T10:00:00Z',
    },
    {
        id_pea: 4,
        uuid: 'pea-u4',
        nombre_asignatura: 'Ingeniería Web',
        nombre_carrera: 'Software',
        id_carrera: 9,
        nombre_nivel: 'Cuarto Semestre',
        id_nivel: 4,
        paralelo: 'A',
        modalidad: 'Presencial',
        estado: 'Aprobado',
        docente_nombre: 'Ing. Ana Pérez',
        id_docente_sigafi: '1700000001',
        fecha_actualizacion: '2026-06-04T10:00:00Z',
    },
    {
        id_pea: 0,
        uuid: '',
        nombre_asignatura: 'Ética Profesional',
        nombre_carrera: 'Software',
        id_carrera: 9,
        nombre_nivel: 'Primer Semestre',
        id_nivel: 1,
        paralelo: 'A',
        modalidad: 'Presencial',
        estado: 'SinIniciar',
        docente_nombre: 'Ing. Pedro Mora',
        id_docente_sigafi: '1700000004',
    },
];

describe('Role Dashboards & DocenteActividadesPanel — Lote 4', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetDocenteCarreras.mockResolvedValue([{ id_carrera: 9, nombre: 'Software' }]);
        mockGetCarrerasInst.mockResolvedValue([
            { id_carrera: 9, nombre: 'Software' },
            { id_carrera: 10, nombre: 'Redes' },
        ]);
        mockGetBandejaPeas.mockResolvedValue(samplePeas);
        mockDescargarDossier.mockResolvedValue(undefined);
    });

    it('cubre DocenteActividadesPanel y getAvanceDetalle en todos los estados y filtros', () => {
        for (const st of ['Aprobado', 'RevisadoAcad', 'RevisadoCoord', 'EnRevision', 'Corregido', 'Observado', 'Borrador', 'SinIniciar']) {
            expect(getAvanceDetalle(st).porcentaje).toBeGreaterThanOrEqual(0);
        }

        const onIniciar = vi.fn();
        const onContinuar = vi.fn();
        const onAbrirExp = vi.fn();
        const onVerPort = vi.fn();

        const materias: any[] = [
            {
                id_asignacion: 1,
                id_expediente: 50,
                id_pea: 10,
                nombre_asignatura: 'Algoritmos',
                nombre_carrera: 'Software',
                nombre_nivel: 'Primer Semestre',
                id_nivel: 1,
                paralelo: 'A',
                estado_pea: 'Observado',
                estado_portafolio: 'Observado',
                documentos_requeridos: 2,
                documentos_creados: 2,
                documentos_aprobados: 0,
                documentos_observados: 1,
                documentos_en_revision: 0,
            },
            {
                id_asignacion: 2,
                id_pea: 0,
                nombre_asignatura: 'Cálculo',
                nombre_carrera: 'Software',
                nombre_nivel: 'Segundo Semestre',
                id_nivel: 2,
                paralelo: 'B',
                estado_pea: 'SinIniciar',
                estado_portafolio: 'SinIniciar',
                documentos_requeridos: 2,
                documentos_creados: 0,
                documentos_aprobados: 0,
                documentos_observados: 0,
                documentos_en_revision: 0,
            },
            {
                id_asignacion: 3,
                id_pea: 12,
                nombre_asignatura: 'Programación',
                nombre_carrera: 'Software',
                nombre_nivel: 'Primer Semestre',
                id_nivel: 1,
                paralelo: 'A',
                estado_pea: 'Borrador',
                estado_portafolio: 'EnProgreso',
                documentos_requeridos: 2,
                documentos_creados: 1,
                documentos_aprobados: 0,
                documentos_observados: 0,
                documentos_en_revision: 0,
            },
        ];

        const { rerender } = render(
            <DocenteActividadesPanel
                materias={materias}
                loading={false}
                onIniciarPea={onIniciar}
                onContinuarPea={onContinuar}
                onAbrirExpediente={onAbrirExp}
                onVerPortafolio={onVerPort}
                creatingPeaId={null}
            />
        );

        expect(screen.getByText('Algoritmos')).toBeInTheDocument();
        expect(screen.getByText('Cálculo')).toBeInTheDocument();

        // Click botón Portafolio / Corregir
        fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
        expect(onAbrirExp).toHaveBeenCalledWith(50);

        // Click tarjeta sin PEA -> onIniciarPea
        fireEvent.click(screen.getByLabelText('Elaborar PEA de Cálculo'));
        expect(onIniciar).toHaveBeenCalledWith(expect.objectContaining({ id_asignacion: 2 }));

        // Teclado Enter en tarjeta con PEA -> onContinuarPea
        fireEvent.keyDown(screen.getByLabelText('Continuar PEA de Programación'), { key: 'Enter' });
        expect(onContinuar).toHaveBeenCalledWith(expect.objectContaining({ id_asignacion: 3 }));

        // Filtro de semestre
        fireEvent.change(screen.getByLabelText('Semestre...'), { target: { value: '2' } });
        expect(screen.queryByText('Algoritmos')).not.toBeInTheDocument();
        expect(screen.getByText('Cálculo')).toBeInTheDocument();

        // Ver portafolio completo
        fireEvent.click(screen.getByText('Ver portafolio completo'));
        expect(onVerPort).toHaveBeenCalled();

        // Estado vacío y loading
        rerender(
            <DocenteActividadesPanel
                materias={[]}
                loading={true}
                onIniciarPea={onIniciar}
                onContinuarPea={onContinuar}
                creatingPeaId={null}
            />
        );
        rerender(
            <DocenteActividadesPanel
                materias={[]}
                loading={false}
                onIniciarPea={onIniciar}
                onContinuarPea={onContinuar}
                creatingPeaId={null}
            />
        );
        expect(screen.getByText(/No se registran asignaturas asignadas/)).toBeInTheDocument();
    });

    it('cubre CoordCarreraDashboard: carga, tabs, búsqueda, filtro de semestre y selección en lote', async () => {
        render(
            <MemoryRouter>
                <CoordCarreraDashboard />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getAllByText('Algoritmos').length).toBeGreaterThanOrEqual(1);
        });

        // Cambiar tabs
        fireEvent.click(screen.getByRole('button', { name: /Pendientes/i }));
        expect(screen.getAllByText('Algoritmos').length).toBeGreaterThanOrEqual(1);

        fireEvent.click(screen.getByRole('button', { name: /Mis asignaturas/i }));
        fireEvent.click(screen.getByRole('button', { name: /Todas/i }));

        // Búsqueda
        const searchInput = screen.getByPlaceholderText(/Buscar asignatura|docente/i);
        fireEvent.change(searchInput, { target: { value: 'Algoritmos' } });
        expect(screen.getAllByText('Algoritmos').length).toBeGreaterThanOrEqual(1);
        fireEvent.change(searchInput, { target: { value: '' } });

        // Seleccionar visibles en BatchDownloadBar
        const checkboxes = screen.getAllByRole('checkbox');
        if (checkboxes.length > 0) {
            fireEvent.click(checkboxes[0]);
        }
    });

    it('cubre CoordAcadDashboard: carga, tabs, filtros y búsqueda', async () => {
        render(
            <MemoryRouter>
                <CoordAcadDashboard />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getAllByText('Base de Datos').length).toBeGreaterThanOrEqual(1);
        });

        fireEvent.click(screen.getByRole('button', { name: /Todas/i }));
        expect(screen.getAllByText('Algoritmos').length).toBeGreaterThanOrEqual(1);

        fireEvent.click(screen.getByRole('button', { name: /Mis asignaturas/i }));
        fireEvent.click(screen.getByRole('button', { name: /Pendientes de aprobación/i }));

        const searchInput = screen.getByPlaceholderText(/Buscar asignatura|docente/i);
        fireEvent.change(searchInput, { target: { value: 'Base' } });
        expect(screen.getAllByText('Base de Datos').length).toBeGreaterThanOrEqual(1);
    });

    it('cubre VicerrectorDashboard: carga, filtros, búsqueda y descarga de dossier', async () => {
        render(
            <MemoryRouter>
                <VicerrectorDashboard />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Redes I')).toBeInTheDocument();
        });

        const searchInput = screen.getByPlaceholderText(/Buscar asignatura|docente|carrera/i);
        fireEvent.change(searchInput, { target: { value: 'Redes' } });
        expect(screen.getByText('Redes I')).toBeInTheDocument();
        fireEvent.change(searchInput, { target: { value: '' } });

        // Cambio de período
        fireEvent.change(screen.getByLabelText('Período'), { target: { value: 'ABR2026' } });
        await waitFor(() => {
            expect(mockGetBandejaPeas).toHaveBeenCalledWith({ idPeriodo: 'ABR2026' });
        });
    });
});
