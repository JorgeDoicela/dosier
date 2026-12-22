import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPut = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();

vi.mock('../../api/axios_config', () => ({
    default: {
        get: (...args: any[]) => mockGet(...args),
        post: (...args: any[]) => mockPost(...args),
        put: (...args: any[]) => mockPut(...args),
        patch: (...args: any[]) => mockPatch(...args),
        delete: (...args: any[]) => mockDelete(...args),
    },
}));

vi.mock('../periodosService', () => ({
    getPeriodosAcademicos: vi.fn().mockResolvedValue([]),
    invalidatePeriodosCache: vi.fn(),
}));

import {
    getCatalogoPlanificacion,
    getCumplimientoEvento,
    desglosarEvento,
    getContextDescription,
    resolveEventUrl,
} from '../calendarioService';
import { configuracionService } from '../configuracionService';
import { documentPortfolioService } from '../documentPortfolioService';
import { emailService } from '../emailService';
import { descargarLotePeas } from '../peaService';
import { usersService } from '../usersService';

describe('Cobertura de servicios modificados (Lote 1)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('cubre calendarioService: catalogo, cumplimiento, desglosar, contexto y resolveEventUrl', async () => {
        mockGet.mockResolvedValueOnce({ data: { plantillas: [], periodos: [], carreras: [], docentes: [] } });
        const cat = await getCatalogoPlanificacion(9);
        expect(cat.plantillas).toEqual([]);
        expect(mockGet).toHaveBeenCalledWith('/calendario/catalogo-planificacion', { params: { idCarrera: 9 } });

        mockGet.mockResolvedValueOnce({ data: { plantillas: [], periodos: [], carreras: [], docentes: [] } });
        await getCatalogoPlanificacion();
        expect(mockGet).toHaveBeenLastCalledWith('/calendario/catalogo-planificacion', { params: undefined });

        mockGet.mockResolvedValueOnce({ data: { total_objetivo: 10, completados: 5 } });
        const cump = await getCumplimientoEvento('ev-1');
        expect(cump.completados).toBe(5);

        mockPost.mockResolvedValueOnce({ data: { uuid: 'ev-hijo-1' } });
        const desg = await desglosarEvento('ev-padre', {
            titulo: 'Entrega PEA',
            fecha_inicio: '2026-05-01',
            fecha_fin: '2026-05-10',
            alcance: 'CARRERA',
        });
        expect(desg.uuid).toBe('ev-hijo-1');

        expect(
            getContextDescription({
                tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                alcance: 'DOCENTE',
                es_privado: false,
            } as any)
        ).toContain('docentes específicos');

        expect(
            getContextDescription({
                tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                alcance: 'COORDINACION',
                es_privado: false,
            } as any)
        ).toContain('Coordinadores de Carrera');

        expect(
            getContextDescription({
                tipo_entidad_origen: 'CALENDARIO_NORMATIVO',
                alcance: 'INSTITUTO',
                categoria_global: 'Institucional',
                es_privado: false,
            } as any)
        ).toContain('calendario curricular');

        expect(resolveEventUrl({ codigo_plantilla: 'PEA_OFICIAL' }, true)).toBe('/documentacion');
        expect(resolveEventUrl({ codigo_plantilla: 'PEA_OFICIAL' }, false)).toBe('/documentacion/mis-proyectos');
    });

    it('cubre configuracionService: getPeriodosVisibilidadConfig y updatePeriodosVisibilidadConfig', async () => {
        mockGet.mockResolvedValueOnce({
            data: {
                max_periodos_visibles: 4,
                mostrar_futuros: true,
                periodos_deshabilitados: ['ABR2025'],
            },
        });
        const cfg = await configuracionService.getPeriodosVisibilidadConfig();
        expect(cfg).toEqual({
            maxPeriodosVisibles: 4,
            mostrarFuturos: true,
            periodosDeshabilitados: ['ABR2025'],
        });

        mockGet.mockResolvedValueOnce({ data: null });
        const cfgDefault = await configuracionService.getPeriodosVisibilidadConfig();
        expect(cfgDefault).toEqual({
            maxPeriodosVisibles: 3,
            mostrarFuturos: false,
            periodosDeshabilitados: [],
        });

        mockPut.mockResolvedValueOnce({
            data: {
                maxPeriodosVisibles: 5,
                mostrarFuturos: false,
                periodosDeshabilitados: ['OCT2025'],
            },
        });
        const updated = await configuracionService.updatePeriodosVisibilidadConfig({
            maxPeriodosVisibles: 5,
            mostrarFuturos: false,
            periodosDeshabilitados: ['OCT2025'],
        });
        expect(updated.maxPeriodosVisibles).toBe(5);

        mockPut.mockResolvedValueOnce({ data: null });
        const updatedFallback = await configuracionService.updatePeriodosVisibilidadConfig({
            maxPeriodosVisibles: 2,
            mostrarFuturos: true,
            periodosDeshabilitados: ['ABR2024'],
        });
        expect(updatedFallback.periodosDeshabilitados).toEqual(['ABR2024']);
    });

    it('cubre documentPortfolioService: validate, colaboradores, invitaciones, directorio y supervision', async () => {
        mockGet.mockResolvedValueOnce({ data: { is_valid: true, errors: [] } });
        expect((await documentPortfolioService.validateInstance('u1')).is_valid).toBe(true);

        mockDelete.mockResolvedValueOnce({});
        await documentPortfolioService.deleteObservacion('u1', 7);
        expect(mockDelete).toHaveBeenCalledWith('/documents/instances/u1/observaciones/7');

        mockPatch.mockResolvedValueOnce({});
        await documentPortfolioService.respondColaboracion('u1', true);
        expect(mockPatch).toHaveBeenCalledWith('/documents/instances/u1/colaboradores/responder', { aceptar: true });

        mockGet.mockResolvedValueOnce({ data: [{ uuid: 'inv-1' }] });
        expect(await documentPortfolioService.getMisInvitacionesColaboracion()).toHaveLength(1);
        mockGet.mockResolvedValueOnce({ data: null });
        expect(await documentPortfolioService.getMisInvitacionesColaboracion()).toEqual([]);

        mockGet.mockResolvedValueOnce({ data: [{ uuid: 'col-1' }] });
        expect(await documentPortfolioService.getMisColaboracionesActivas()).toHaveLength(1);
        mockGet.mockResolvedValueOnce({ data: null });
        expect(await documentPortfolioService.getMisColaboracionesActivas()).toEqual([]);

        mockGet.mockResolvedValueOnce({ data: [{ id_sigafi: '1700' }] });
        expect(await documentPortfolioService.getDocentesDirectorio('  Ana  ')).toHaveLength(1);
        expect(mockGet).toHaveBeenLastCalledWith('/documents/instances/colaboradores/directorio', { params: { q: 'Ana' } });

        mockGet.mockResolvedValueOnce({ data: null });
        expect(await documentPortfolioService.getDocentesDirectorio('')).toEqual([]);

        mockGet.mockResolvedValueOnce({ data: [{ id_expediente: 1 }] });
        expect(await documentPortfolioService.getSupervisionExpedientes({ idPeriodo: 'OCT2026' })).toHaveLength(1);
        mockGet.mockResolvedValueOnce({ data: null });
        expect(await documentPortfolioService.getSupervisionExpedientes()).toEqual([]);
    });

    it('cubre emailService: getTemplates, getGroups, createGroup, updateGroup y deleteGroup', async () => {
        mockGet.mockResolvedValueOnce({ data: [{ id_template: 1 }] });
        expect(await emailService.getTemplates({ categoria: 'PEA' })).toHaveLength(1);

        mockGet.mockResolvedValueOnce({ data: [{ id_grupo: 2 }] });
        expect(await emailService.getGroups(9)).toHaveLength(1);
        mockGet.mockResolvedValueOnce({ data: null });
        expect(await emailService.getGroups()).toEqual([]);

        mockPost.mockResolvedValueOnce({ data: { id_grupo: 3 } });
        expect((await emailService.createGroup({ nombre: 'G1', miembros_user_ids: [1] } as any)).id_grupo).toBe(3);

        mockPut.mockResolvedValueOnce({ data: { id_grupo: 3, nombre: 'G1-edit' } });
        expect((await emailService.updateGroup(3, { nombre: 'G1-edit', miembros_user_ids: [1] } as any)).nombre).toBe('G1-edit');

        mockDelete.mockResolvedValueOnce({});
        await emailService.deleteGroup(3);
        expect(mockDelete).toHaveBeenCalledWith('/Admin/email-engine/groups/3');
    });

    it('cubre peaService.descargarLotePeas (zip y pdf_consolidado) y usersService.updateUserElegible', async () => {
        const createObjectURL = vi.fn(() => 'blob:mock-url');
        const revokeObjectURL = vi.fn();
        Object.defineProperty(window.URL, 'createObjectURL', { value: createObjectURL, writable: true });
        Object.defineProperty(window.URL, 'revokeObjectURL', { value: revokeObjectURL, writable: true });

        const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        mockPost.mockResolvedValueOnce({
            data: new Uint8Array([1, 2, 3]),
            headers: {
                'content-disposition': 'attachment; filename="lote_software.zip"',
                'x-batch-total-documents': '4',
            },
        });
        const rZip = await descargarLotePeas({ formato: 'zip', id_periodo: 'OCT2026', uuids: ['u1'] });
        expect(rZip).toEqual({ fileName: 'lote_software.zip', totalDocumentos: 4 });

        mockPost.mockResolvedValueOnce({
            data: new Uint8Array([4, 5]),
            headers: {},
        });
        const rPdf = await descargarLotePeas({ formato: 'pdf_consolidado', uuids: ['u1'] });
        expect(rPdf).toEqual({ fileName: 'DOSIER_LOTE_FILTRO.pdf', totalDocumentos: 0 });
        expect(clickSpy).toHaveBeenCalledTimes(2);
        expect(revokeObjectURL).toHaveBeenCalledTimes(2);
        clickSpy.mockRestore();

        mockPatch.mockResolvedValueOnce({ data: { id_usuario: 15, elegible: true } });
        const eleg = await usersService.updateUserElegible(15, true);
        expect(eleg).toEqual({ id_usuario: 15, elegible: true });
        expect(mockPatch).toHaveBeenCalledWith('/Admin/users/15/elegible', { elegible: true });
    });
});
