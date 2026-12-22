import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AutoridadesPeriodoTab } from '../AutoridadesPeriodoTab';
import { DesignarCoordinadorModal } from '../DesignarCoordinadorModal';
import { ClonarAutoridadesPeriodoModal } from '../ClonarAutoridadesPeriodoModal';
import { carreraCurricularService } from '../../../../../services/carreraCurricularService';
import * as periodosService from '../../../../../services/periodosService';

const addToastMock = vi.fn();
const refreshUserMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: addToastMock })
}));

vi.mock('../../../../../api/AuthContext', () => ({
    useAuth: () => ({
        refreshUser: refreshUserMock,
        isAdmin: false,
        isVicerrector: true
    })
}));

describe('Autoridades por período — Vicerrectorado', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        periodosService.invalidatePeriodosCache(false);
    });

    it('filtra carreras por estado y permite ratificar una autoridad en respaldo', async () => {
        vi.spyOn(periodosService, 'getPeriodosAcademicos').mockResolvedValue([
            {
                id_periodo: 'OCT2026',
                detalle: 'OCTUBRE 2026 - MARZO 2027',
                es_activo: true
            },
            {
                id_periodo: 'ENE2027',
                detalle: 'ENERO - JULIO 2027',
                es_activo: false
            }
        ]);

        vi.spyOn(carreraCurricularService, 'getAutoridadesPorPeriodo').mockResolvedValue({
            id_periodo: 'OCT2026',
            detalle_periodo: 'OCTUBRE 2026 - MARZO 2027',
            es_periodo_activo: true,
            tiene_configuracion_propia: true,
            total_configuradas_periodo: 2,
            rector: null,
            vicerrector: {
                id_autoridad: 1,
                id_sigafi: '1802707511',
                nombre_completo: 'FREDDY BAÑO',
                cargo_curricular: 'VICERRECTOR',
                id_carrera: null,
                id_periodo: 'OCT2026',
                fecha_designacion: '2026-10-01',
                es_heredada: false
            },
            coordinador_academico: {
                id_autoridad: 2,
                id_sigafi: '1720004793',
                nombre_completo: 'CHRISTIAN CASTRO',
                cargo_curricular: 'COORD_ACADEMICO',
                id_carrera: null,
                id_periodo: 'ABR2026',
                fecha_designacion: '2026-04-01',
                es_heredada: true
            },
            coordinadores_carrera: [
                {
                    id_carrera: 9,
                    nombre_carrera: 'Desarrollo de Software',
                    alias_carrera: 'SOF',
                    codigo_carrera: 'SOF',
                    autoridad: {
                        id_autoridad: 3,
                        id_sigafi: '1709890626',
                        nombre_completo: 'WILFRIDO TRUJILLO',
                        cargo_curricular: 'COORD_CARRERA',
                        id_carrera: 9,
                        id_periodo: 'OCT2026',
                        fecha_designacion: '2026-10-01',
                        es_heredada: false
                    }
                },
                {
                    id_carrera: 19,
                    nombre_carrera: 'Gastronomía',
                    alias_carrera: 'GAS',
                    codigo_carrera: 'GAS',
                    autoridad: {
                        id_autoridad: 4,
                        id_sigafi: '1723151781',
                        nombre_completo: 'DANIEL DURAN',
                        cargo_curricular: 'COORD_CARRERA',
                        id_carrera: 19,
                        id_periodo: 'ABR2026',
                        fecha_designacion: '2026-04-01',
                        es_heredada: true
                    }
                }
            ]
        });

        const designarSpy = vi
            .spyOn(carreraCurricularService, 'designarAutoridadPeriodo')
            .mockResolvedValue({
                id_autoridad: 10,
                id_sigafi: '1723151781',
                nombre_completo: 'DANIEL DURAN',
                cargo_curricular: 'COORD_CARRERA',
                id_carrera: 19,
                id_periodo: 'OCT2026',
                fecha_designacion: '2026-12-11',
                es_heredada: false
            });

        render(<AutoridadesPeriodoTab />);

        await waitFor(() => {
            expect(screen.getByText('Desarrollo de Software')).toBeInTheDocument();
            expect(screen.getByText('Gastronomía')).toBeInTheDocument();
        });

        // Filtrar solo respaldo -> debe mostrar Gastronomía y ocultar Desarrollo de Software
        fireEvent.click(screen.getByRole('button', { name: /Respaldo \(1\)/i }));
        expect(screen.queryByText('Desarrollo de Software')).not.toBeInTheDocument();
        expect(screen.getByText('Gastronomía')).toBeInTheDocument();

        // Ratificar coordinador en respaldo (último botón Ratificar corresponde a la fila de Gastronomía)
        const ratificarButtons = screen.getAllByRole('button', { name: 'Ratificar' });
        fireEvent.click(ratificarButtons[ratificarButtons.length - 1]);

        await waitFor(() => {
            expect(designarSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    id_periodo: 'OCT2026',
                    cargo_curricular: 'COORD_CARRERA',
                    id_carrera: 19,
                    id_sigafi: '1723151781'
                })
            );
        });
    });

    it('DesignarCoordinadorModal bloquea conflicto de segregación de funciones y exige confirmación al cambiar Vicerrector activo', async () => {
        vi.spyOn(carreraCurricularService, 'buscarCandidatosCoordinador').mockResolvedValue([
            {
                id_sigafi: '1720004793',
                nombre_completo: 'COORD ACAD ACTUAL',
                email_institucional: 'acad@istpet.edu.ec',
                carreras_actuales: [],
                cargos_actuales: ['COORD_ACADEMICO']
            },
            {
                id_sigafi: '1809999999',
                nombre_completo: 'CANDIDATO LIBRE',
                email_institucional: 'libre@istpet.edu.ec',
                carreras_actuales: [],
                cargos_actuales: []
            }
        ]);

        const designarSpy = vi
            .spyOn(carreraCurricularService, 'designarAutoridadPeriodo')
            .mockResolvedValue({
                id_autoridad: 20,
                id_sigafi: '1809999999',
                nombre_completo: 'CANDIDATO LIBRE',
                cargo_curricular: 'VICERRECTOR',
                id_carrera: null,
                id_periodo: 'OCT2026',
                fecha_designacion: '2026-12-11',
                es_heredada: false
            });

        render(
            <DesignarCoordinadorModal
                isOpen={true}
                cargoCurricular="VICERRECTOR"
                idCarrera={null}
                nombreCarrera="Vicerrector Académico"
                idPeriodo="OCT2026"
                detallePeriodo="OCTUBRE 2026"
                esPeriodoActivo={true}
                coordinadorActualSigafi="1802707511"
                coordinadorActualEsHeredado={false}
                onClose={vi.fn()}
                onDesignated={vi.fn()}
            />
        );

        await waitFor(() => {
            expect(screen.getByText('COORD ACAD ACTUAL')).toBeInTheDocument();
        });

        // Seleccionar candidato con cargo incompatible -> botón confirmar bloqueado
        fireEvent.click(screen.getByText('COORD ACAD ACTUAL'));
        expect(screen.getByText(/Segregación de funciones/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Confirmar designación' })).toBeDisabled();

        // Seleccionar candidato libre -> exige checkbox de confirmación por ser cambio de Vicerrector en período activo
        fireEvent.click(screen.getByText('CANDIDATO LIBRE'));
        const confirmBtn = screen.getByRole('button', { name: 'Confirmar designación' });
        expect(confirmBtn).toBeDisabled();

        const checkbox = screen.getByRole('checkbox');
        fireEvent.click(checkbox);
        expect(confirmBtn).not.toBeDisabled();

        fireEvent.click(confirmBtn);
        await waitFor(() => {
            expect(designarSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    cargo_curricular: 'VICERRECTOR',
                    id_sigafi: '1809999999',
                    confirmar_reemplazo_propio: true
                })
            );
            expect(refreshUserMock).toHaveBeenCalled();
        });
    });

    it('ClonarAutoridadesPeriodoModal bloquea clonación si el período origen no tiene designaciones propias', async () => {
        vi.spyOn(carreraCurricularService, 'getAutoridadesPorPeriodo').mockResolvedValue({
            id_periodo: 'ABR2026',
            detalle_periodo: 'ABRIL 2026',
            es_periodo_activo: false,
            tiene_configuracion_propia: false,
            total_configuradas_periodo: 0,
            vicerrector: null,
            coordinador_academico: null,
            coordinadores_carrera: []
        });

        render(
            <ClonarAutoridadesPeriodoModal
                isOpen={true}
                idPeriodoDestino="OCT2026"
                detallePeriodoDestino="OCTUBRE 2026"
                esPeriodoDestinoActivo={true}
                periodos={[
                    { id_periodo: 'OCT2026', detalle: 'OCTUBRE 2026', es_activo: true },
                    { id_periodo: 'ABR2026', detalle: 'ABRIL 2026', es_activo: false }
                ]}
                onClose={vi.fn()}
                onCloned={vi.fn()}
            />
        );

        await waitFor(() => {
            expect(
                screen.getByText(/Este período no tiene designaciones propias configuradas/i)
            ).toBeInTheDocument();
        });

        expect(screen.getByRole('button', { name: 'Copiar autoridades' })).toBeDisabled();
    });
});
