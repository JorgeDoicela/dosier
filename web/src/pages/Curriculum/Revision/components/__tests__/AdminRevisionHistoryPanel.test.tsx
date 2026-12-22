import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AdminRevisionHistoryPanel } from '../AdminRevisionHistoryPanel';
import { curriculumProjectService } from '../../../../../services/curriculumProjectService';
import { documentPortfolioService } from '../../../../../services/documentPortfolioService';

vi.mock('../../../../../services/curriculumProjectService', () => ({
    curriculumProjectService: {
        getTraceability: vi.fn(),
    },
}));

vi.mock('../../../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getTrazabilidad: vi.fn(),
    },
}));

describe('AdminRevisionHistoryPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('carga y mapea trazabilidad de documento multi-plantilla cuando isPeaDocument es false', async () => {
        (documentPortfolioService.getTrazabilidad as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                id_trazabilidad: 1,
                estado_anterior: 'Borrador',
                estado_nuevo: 'EnRevision',
                fecha_transicion: '2026-05-01T10:00:00Z',
                nombre_usuario: 'Docente Demo',
                rol_usuario: 'DOSIER_DOCENTE',
                motivo: 'Envío inicial a revisión',
                etapa_workflow: 'ETAPA_1',
                hash_integridad_sha256: 'abc123',
            },
            {
                id_trazabilidad: 2,
                estado_anterior: null,
                estado_nuevo: 'Borrador',
                fecha_transicion: '2026-04-30T09:00:00Z',
                nombre_usuario: null,
                rol_usuario: null,
                motivo: null,
                etapa_workflow: 'Creación del instrumento',
                hash_integridad_sha256: null,
            },
        ]);

        render(
            <AdminRevisionHistoryPanel
                projectUuid="proj-uuid"
                instanceUuid="inst-uuid"
                isPeaDocument={false}
                project={{ title: 'Plan Analítico', carrera: 'Software', periodo: '2026-1' } as any}
            />
        );

        await waitFor(() => {
            expect(documentPortfolioService.getTrazabilidad).toHaveBeenCalledWith('inst-uuid');
        });

        expect(await screen.findByText('Envío inicial a revisión')).toBeInTheDocument();
        expect(screen.getByText('Docente Demo')).toBeInTheDocument();
        expect(screen.getByText('Sistema')).toBeInTheDocument();
        expect(screen.getByText('Creación del documento')).toBeInTheDocument();
    });

    it('usa projectUuid como fallback cuando isPeaDocument es false y no hay instanceUuid', async () => {
        (documentPortfolioService.getTrazabilidad as ReturnType<typeof vi.fn>).mockResolvedValue([]);

        render(
            <AdminRevisionHistoryPanel
                projectUuid="proj-only-uuid"
                isPeaDocument={false}
            />
        );

        await waitFor(() => {
            expect(documentPortfolioService.getTrazabilidad).toHaveBeenCalledWith('proj-only-uuid');
        });
        expect(await screen.findByText(/Aún no se registran revisiones/i)).toBeInTheDocument();
    });

    it('carga trazabilidad clásica de PEA cuando isPeaDocument es true', async () => {
        (curriculumProjectService.getTraceability as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                id_trazabilidad: 10,
                estado_anterior: 'EnRevision',
                estado_nuevo: 'Aprobado',
                fecha_transicion: '2026-05-02T12:00:00Z',
                nombre_usuario: 'Coord. Carrera',
                motivo: 'Firma digital aprobada',
            },
        ]);

        render(
            <AdminRevisionHistoryPanel
                projectUuid="pea-uuid"
                isPeaDocument={true}
                pea={{ nombreAsignatura: 'Cálculo I', nombreCarrera: 'Mecánica', idPeriodo: '2026-1' } as any}
            />
        );

        await waitFor(() => {
            expect(curriculumProjectService.getTraceability).toHaveBeenCalledWith('pea-uuid');
        });
        expect(await screen.findByText('Firma digital aprobada')).toBeInTheDocument();
        expect(screen.getByText('Cálculo I')).toBeInTheDocument();
    });

    it('maneja respuesta no-array en getTraceability y fallback a pea.trazabilidades en error', async () => {
        (curriculumProjectService.getTraceability as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

        const { unmount } = render(
            <AdminRevisionHistoryPanel projectUuid="pea-null" isPeaDocument={true} />
        );

        expect(await screen.findByText(/Aún no se registran revisiones/i)).toBeInTheDocument();
        unmount();

        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        (curriculumProjectService.getTraceability as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('fail'));

        render(
            <AdminRevisionHistoryPanel
                projectUuid="pea-err"
                isPeaDocument={true}
                pea={{
                    trazabilidades: [
                        {
                            estadoAnterior: 'Borrador',
                            estadoNuevo: 'Observado',
                            motivo: 'Observación de respaldo',
                            nombreUsuario: 'Revisor',
                        },
                    ],
                } as any}
            />
        );

        expect(await screen.findByText('Observación de respaldo')).toBeInTheDocument();
        errSpy.mockRestore();
    });
});
