import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockGetObsPea = vi.fn();
const mockAddObsPea = vi.fn();
const mockDelObsPea = vi.fn();
const mockGetPeaByUuid = vi.fn();
const mockFirmarPea = vi.fn();
const mockCambiarEstadoPea = vi.fn();
const mockGetInstById = vi.fn();
const mockResolveInst = vi.fn();
const mockGetCaps = vi.fn();
const mockValidateInst = vi.fn();
const mockTransition = vi.fn();
const mockGetObsDoc = vi.fn();
const mockAddObsDoc = vi.fn();
const mockDelObsDoc = vi.fn();
const mockGetTrazDoc = vi.fn();
const mockGetTemplate = vi.fn();

vi.mock('../../../../../api/AuthContext', () => ({
    useAuth: () => ({
        isAdmin: false,
        isCoordCarrera: true,
        isCoordAcad: false,
        isVicerrector: false,
    }),
}));

vi.mock('../../../../../services/peaService', () => ({
    getObservacionesPea: (...args: any[]) => mockGetObsPea(...args),
    agregarObservacionPea: (...args: any[]) => mockAddObsPea(...args),
    eliminarObservacionPea: (...args: any[]) => mockDelObsPea(...args),
    getPeaByUuid: (...args: any[]) => mockGetPeaByUuid(...args),
    firmarPea: (...args: any[]) => mockFirmarPea(...args),
    cambiarEstadoPea: (...args: any[]) => mockCambiarEstadoPea(...args),
    descargarPeaPdfOficial: vi.fn().mockResolvedValue(new Blob(['pdf'])),
}));

vi.mock('../../../../../services/documentInstanceService', () => ({
    documentInstanceService: {
        getById: (...args: any[]) => mockGetInstById(...args),
        resolve: (...args: any[]) => mockResolveInst(...args),
        downloadPdf: vi.fn().mockResolvedValue(new Blob(['pdf'])),
        getInstancePdf: vi.fn().mockResolvedValue(new Blob(['pdf'])),
    },
}));

vi.mock('../../../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getCapabilities: (...args: any[]) => mockGetCaps(...args),
        validateInstance: (...args: any[]) => mockValidateInst(...args),
        transitionWorkflow: (...args: any[]) => mockTransition(...args),
        getObservaciones: (...args: any[]) => mockGetObsDoc(...args),
        addObservacion: (...args: any[]) => mockAddObsDoc(...args),
        deleteObservacion: (...args: any[]) => mockDelObsDoc(...args),
        getTrazabilidad: (...args: any[]) => mockGetTrazDoc(...args),
    },
}));

vi.mock('../../../../../services/documentTemplateService', () => ({
    documentTemplateService: {
        getByCode: (...args: any[]) => mockGetTemplate(...args),
        getTemplateByCode: (...args: any[]) => mockGetTemplate(...args),
    },
}));

import { useRevisionTecnicaComments } from '../useRevisionTecnicaComments';
import { useRevisionTecnicaData } from '../useRevisionTecnicaData';

describe('Revision Técnica Hooks — Lote 6', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.defineProperty(window.URL, 'createObjectURL', { value: vi.fn(() => 'blob:pdf'), writable: true });
        Object.defineProperty(window.URL, 'revokeObjectURL', { value: vi.fn(), writable: true });
        mockGetCaps.mockResolvedValue({ workflow_state: 'EnRevision', siguiente_estado: 'RevisadoCoord' });
        mockValidateInst.mockResolvedValue({ is_valid: true, errors: [] });
        mockGetTemplate.mockResolvedValue({ schema_json: '{}' });
        mockGetTrazDoc.mockResolvedValue([]);
    });

    it('cubre useRevisionTecnicaComments en modo PEA y modo multi-documento (cargar, guardar, eliminar y error)', async () => {
        const addToast = vi.fn();

        // 1. Modo PEA
        mockGetObsPea.mockResolvedValueOnce([
            {
                id_observacion: 1,
                uuid: 'obs-1',
                estado: 'Pendiente',
                texto_observacion: 'Revisar objetivo',
                seccion_afectada: 'ObjetivoAsignatura',
                nombre_observador: 'Coord',
                fecha_observacion: '2026-06-01',
            },
        ]);
        mockAddObsPea.mockResolvedValueOnce({
            id_observacion: 2,
            uuid: 'obs-2',
            estado: 'Pendiente',
            texto_observacion: 'Agregar biblio',
            seccion_afectada: 'Bibliografia',
            fecha_observacion: '2026-06-02',
        });
        mockDelObsPea.mockResolvedValueOnce(undefined);

        const { result: peaHook, rerender } = renderHook(
            ({ field }) =>
                useRevisionTecnicaComments({
                    projectUuid: 'pea-1',
                    isPeaDocument: true,
                    activeCommentField: field,
                    addToast,
                }),
            { initialProps: { field: 'ObjetivoAsignatura' } }
        );

        await waitFor(() => {
            expect(peaHook.current.comments.ObjetivoAsignatura).toHaveLength(1);
        });

        await act(async () => {
            await peaHook.current.saveCommentForSection('Bibliografia', 'Agregar biblio');
        });
        expect(peaHook.current.comments.Bibliografia).toHaveLength(1);

        await act(async () => {
            await peaHook.current.removeCommentLocal('Bibliografia', 2);
        });
        expect(peaHook.current.comments.Bibliografia).toHaveLength(0);

        rerender({ field: 'Bibliografia' });

        // 2. Modo multi-documento
        mockGetObsDoc.mockResolvedValueOnce([
            {
                id_observacion: 10,
                uuid: 'dobs-1',
                estado: 'Pendiente',
                descripcion: 'Corregir matriz',
                seccion: 'Matriz',
                nombre_autor: 'Coord',
                fecha_creacion: '2026-06-01',
            },
        ]);
        mockAddObsDoc.mockResolvedValueOnce({
            id_observacion: 11,
            uuid: 'dobs-2',
            estado: 'Pendiente',
            descripcion: 'Falta firma',
            seccion: 'Firmas',
            fecha_creacion: '2026-06-02',
        });
        mockDelObsDoc.mockResolvedValueOnce(undefined);

        const { result: docHook } = renderHook(() =>
            useRevisionTecnicaComments({
                projectUuid: 'doc-1',
                instanceUuid: 'doc-1',
                isPeaDocument: false,
                activeCommentField: 'Matriz',
                addToast,
            })
        );

        await waitFor(() => {
            expect(docHook.current.comments.Matriz).toHaveLength(1);
        });

        await act(async () => {
            await docHook.current.saveCommentForSection('Firmas', 'Falta firma');
        });
        expect(docHook.current.comments.Firmas).toHaveLength(1);

        await act(async () => {
            await docHook.current.removeCommentLocal('Firmas', 11);
        });
        expect(docHook.current.comments.Firmas).toHaveLength(0);
    });

    it('cubre useRevisionTecnicaData en modo multi-documento (PLAN_ANALITICO): carga, aprobar y devolver', async () => {
        const addToast = vi.fn();
        mockGetInstById.mockResolvedValue({
            uuid: 'inst-pa-1',
            template_code: 'PLAN_ANALITICO',
            template_name: 'Plan Analítico 2026',
            workflow_state: 'EnRevision',
            id_periodo: 'OCT2026',
            data_snapshot_json: JSON.stringify({
                NombreAsignatura: 'Cálculo I',
                Carrera: 'Software',
                TotalHorasAsignatura: 96,
                HorasContactoDocente: 32,
                HorasPracticoExperimental: 32,
                HorasAutonomo: 32,
            }),
        });
        mockTransition.mockResolvedValue({ estado_nuevo: 'RevisadoCoord' });

        const { result } = renderHook(() =>
            useRevisionTecnicaData({
                projectUuid: 'inst-pa-1',
                comments: {
                    Objetivo: [{ id: 1, uuid: 'c1', status: 'Pendiente', text: 'Ajustar', creadoEn: '', nombreUsuario: 'Coord' }],
                },
                addToast,
            })
        );

        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });

        expect(result.current.isPeaDocument).toBe(false);
        expect(result.current.project?.title).toBe('Cálculo I');

        let okApprove = false;
        await act(async () => {
            okApprove = await result.current.handleAprobar('Conforme');
        });
        expect(okApprove).toBe(true);
        expect(mockTransition).toHaveBeenCalledWith('inst-pa-1', 'RevisadoCoord', 'Conforme');

        let okReturn = false;
        await act(async () => {
            okReturn = await result.current.handleDevolver('2026-07-01');
        });
        expect(okReturn).toBe(true);
        expect(mockTransition).toHaveBeenCalledWith('inst-pa-1', 'Observado', expect.stringContaining('2026-07-01'));
    });

    it('cubre useRevisionTecnicaData en modo PEA (directo + fallback legacy): aprobar y devolver', async () => {
        const addToast = vi.fn();
        mockGetInstById.mockResolvedValue({
            uuid: 'inst-pea-1',
            template_code: 'PEA_OFICIAL',
            entity_uuid: 'pea-uuid-1',
            workflow_state: 'EnRevision',
        });
        mockGetPeaByUuid.mockResolvedValue({
            uuid: 'pea-uuid-1',
            nombreAsignatura: 'Algoritmos',
            nombreCarrera: 'Software',
            estado: 'EnRevision',
            totalHorasAsignatura: 96,
            horasContactoDocente: 32,
            horasPracticoExperimental: 32,
            horasAutonomo: 32,
        });
        mockFirmarPea.mockResolvedValue({ firmaCode: 'DFRM-123', estadoNuevo: 'RevisadoCoord' });
        mockCambiarEstadoPea.mockResolvedValue({});

        const { result } = renderHook(() =>
            useRevisionTecnicaData({
                projectUuid: 'inst-pea-1',
                comments: {
                    Objetivo: [{ id: 1, uuid: 'c1', status: 'Pendiente', text: 'Mejorar', creadoEn: '', nombreUsuario: 'Coord' }],
                },
                addToast,
            })
        );

        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });
        expect(result.current.isPeaDocument).toBe(true);

        await act(async () => {
            await result.current.handleAprobar('Avalado', 'secret');
        });
        expect(mockFirmarPea).toHaveBeenCalled();

        await act(async () => {
            await result.current.handleDevolver();
        });
        expect(mockCambiarEstadoPea).toHaveBeenCalledWith('pea-uuid-1', 'Observado', undefined, expect.stringContaining('Mejorar'));
    });
});
