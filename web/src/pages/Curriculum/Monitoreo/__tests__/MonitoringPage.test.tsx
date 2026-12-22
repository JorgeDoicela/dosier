import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MonitoringPage } from '../MonitoringPage';
import { monitoreoService } from '../../../../services/monitoreoService';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../../services/monitoreoService', () => ({
    monitoreoService: {
        getProjectDetail: vi.fn(),
    },
}));

vi.mock('../../../../hooks/useWorkflowStates', () => ({
    useWorkflowStates: () => ({
        getEstadoConfig: (estado: string) => ({
            label: estado,
            badge: 'badge-default',
            dot: 'dot-default',
            style: {},
            dotStyle: {},
        }),
    }),
}));

describe('MonitoringPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renderiza detalle curricular en contexto docente (/mis-proyectos/), muestra unidades, firmas y ejecuta volver atrás', async () => {
        (monitoreoService.getProjectDetail as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            titulo: 'Programación Web Avanzada',
            estado: 'Aprobado',
            directorProyecto: 'Ing. María Gómez',
            periodo: '2026-I',
            carrera: 'Desarrollo de Software',
            codigo_asignatura: 'SOF-301',
            modalidad: 'Presencial',
            horas_totales: 144,
            creditos: 3,
            horas_docencia: 48,
            horas_practico_experimental: 48,
            horas_autonomo: 48,
            avancePorcentaje: 100,
            unidades: [
                {
                    numero_unidad: 1,
                    nombre_unidad: 'Arquitectura Frontend',
                    horas_docencia: 16,
                    horas_practico_exp: 16,
                    horas_autonomo: 16,
                    total_horas_unidad: 48,
                    temas: [
                        { numero_tema: 1, titulo_tema: 'Componentes React' },
                    ],
                },
            ],
            firmas: {
                elaborado: { firmante: 'Ing. María Gómez', fecha: '2026-04-01' },
                revisadoCoord: { firmante: 'Coord. Carrera', fecha: '2026-04-02' },
                revisadoAcad: { firmante: 'Coord. Académica', fecha: '2026-04-03' },
                aprobado: { firmante: 'Vicerrector', fecha: '2026-04-04' },
            },
        });

        render(
            <MemoryRouter initialEntries={['/documentacion/mis-proyectos/monitoreo/uuid-1']}>
                <Routes>
                    <Route path="/documentacion/mis-proyectos/monitoreo/:projectUuid" element={<MonitoringPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Programación Web Avanzada')).toBeInTheDocument());
        expect(screen.getByText('Portafolio Docente')).toBeInTheDocument();
        expect(screen.getByText('Arquitectura Frontend')).toBeInTheDocument();
        expect(screen.getByText('Componentes React')).toBeInTheDocument();
        expect(screen.getByText('Legalizado Oficial')).toBeInTheDocument();

        const backButton = screen.getByRole('button', { name: /Volver a Portafolio Docente/i });
        fireEvent.click(backButton);
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('renderiza en contexto de Supervisión Curricular sin unidades y con firmas pendientes', async () => {
        (monitoreoService.getProjectDetail as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            titulo: 'Bases de Datos II',
            estado: 'Borrador',
            unidades: [],
            firmas: {},
        });

        render(
            <MemoryRouter initialEntries={['/documentacion/monitoreo/uuid-2']}>
                <Routes>
                    <Route path="/documentacion/monitoreo/:projectUuid" element={<MonitoringPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Bases de Datos II')).toBeInTheDocument());
        expect(screen.getByText('Supervisión Curricular')).toBeInTheDocument();
        expect(screen.getByText('Sin unidades temáticas registradas en este PEA.')).toBeInTheDocument();
        expect(screen.getAllByText('Pendiente').length).toBe(4);
    });

    it('muestra pantalla de error cuando falla getProjectDetail', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        (monitoreoService.getProjectDetail as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
            response: { data: { message: 'PEA no encontrado' } },
        });

        render(
            <MemoryRouter initialEntries={['/documentacion/monitoreo/uuid-err']}>
                <Routes>
                    <Route path="/documentacion/monitoreo/:projectUuid" element={<MonitoringPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByText('Error de Carga')).toBeInTheDocument());
        expect(screen.getByText('PEA no encontrado')).toBeInTheDocument();
        consoleSpy.mockRestore();
    });
});
