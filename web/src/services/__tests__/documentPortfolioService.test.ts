import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../api/axios_config';
import { documentPortfolioService } from '../documentPortfolioService';

vi.mock('../../api/axios_config', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        patch: vi.fn(),
    },
}));

describe('documentPortfolioService — portafolio multi-documento y workflow', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('consulta el catálogo de plantillas filtrando por ámbito', async () => {
        (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            data: [{ code: 'PLAN_ANALITICO', name: 'Plan Analítico', scope_type: 'ASIGNATURA', cardinality: 'SINGLE' }],
        });

        const items = await documentPortfolioService.getTemplateCatalog('ASIGNATURA');
        expect(api.get).toHaveBeenCalledWith('/documents/instances/portfolio/templates', {
            params: { scopeType: 'ASIGNATURA' },
        });
        expect(items).toHaveLength(1);
        expect(items[0].code).toBe('PLAN_ANALITICO');
    });

    it('crea una instancia de portafolio con herencia declarativa', async () => {
        (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            data: { success: true, inherited_from_parent: true, document: { uuid: 'inst-1', template_code: 'PLAN_ANALITICO' } },
        });

        const res = await documentPortfolioService.createPortfolioInstance({
            template_code: 'PLAN_ANALITICO',
            id_expediente: 42,
            inherit_from_parent: true,
        });

        expect(api.post).toHaveBeenCalledWith('/documents/instances/portfolio', {
            template_code: 'PLAN_ANALITICO',
            id_expediente: 42,
            inherit_from_parent: true,
        });
        expect(res.success).toBe(true);
        expect(res.inherited_from_parent).toBe(true);
    });

    it('ejecuta transición de workflow y sincronización desde documento padre', async () => {
        (api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { success: true, estado_nuevo: 'EnRevision' } });
        (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { success: true, fields_synced: 3 } });

        await documentPortfolioService.transitionWorkflow('inst-1', 'EnRevision', 'Listo para revisión');
        expect(api.patch).toHaveBeenCalledWith('/documents/instances/inst-1/workflow', {
            estado_destino: 'EnRevision',
            motivo: 'Listo para revisión',
        });

        const sync = await documentPortfolioService.syncFromParent('inst-1', true);
        expect(api.post).toHaveBeenCalledWith('/documents/instances/inst-1/sync-parent', null, {
            params: { overwrite: true },
        });
        expect(sync.fields_synced).toBe(3);

        (api.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { success: true, fields_synced: 1 } });
        await documentPortfolioService.syncFromParent('inst-1');
        expect(api.post).toHaveBeenCalledWith('/documents/instances/inst-1/sync-parent', null, {
            params: { overwrite: false },
        });

        (api.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: { success: true } });
        await documentPortfolioService.transitionWorkflow('inst-1', 'Borrador');
        expect(api.patch).toHaveBeenCalledWith('/documents/instances/inst-1/workflow', {
            estado_destino: 'Borrador',
            motivo: null,
        });
    });

    it('consulta expediente, ámbito, capacidades, observaciones, trazabilidad, colaboradores y bandeja', async () => {
        (api.get as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({ data: null }) // getTemplateCatalog sin scope y no-array
            .mockResolvedValueOnce({ data: { id_expediente: 10, documentos: [] } }) // getExpedientePortfolio
            .mockResolvedValueOnce({ data: [{ uuid: 'doc-1' }] }) // getScopeDocuments
            .mockResolvedValueOnce({ data: { can_read: true, can_edit: true } }) // getCapabilities
            .mockResolvedValueOnce({ data: [{ uuid: 'obs-1' }] }) // getObservaciones
            .mockResolvedValueOnce({ data: [{ id: 1 }] }) // getTrazabilidad
            .mockResolvedValueOnce({ data: [{ id_sigafi_docente: '1701' }] }) // getColaboradores
            .mockResolvedValueOnce({ data: [{ uuid: 'tray-1' }] }) // getPortfolioTray
            .mockResolvedValueOnce({ data: [{ template_code: 'PEA_OFICIAL', total: 2 }] }); // getPortfolioAnalytics

        (api.post as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({ data: { uuid: 'obs-2' } }) // addObservacion
            .mockResolvedValueOnce({ data: { id_sigafi_docente: '1702' } }); // inviteColaborador

        (api.patch as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({ data: {} }) // subsanarObservacion
            .mockResolvedValueOnce({ data: {} }); // respondColaboracion

        expect(await documentPortfolioService.getTemplateCatalog()).toEqual([]);

        const exp = await documentPortfolioService.getExpedientePortfolio(10);
        expect(api.get).toHaveBeenCalledWith('/documents/instances/portfolio/expediente/10');
        expect(exp.id_expediente).toBe(10);

        const scopeDocs = await documentPortfolioService.getScopeDocuments('DOCENTE', { idPeriodo: 'P1' });
        expect(api.get).toHaveBeenCalledWith('/documents/instances/portfolio/scope', {
            params: { scopeType: 'DOCENTE', idPeriodo: 'P1' },
        });
        expect(scopeDocs).toHaveLength(1);

        const caps = await documentPortfolioService.getCapabilities('doc-1');
        expect(caps.can_edit).toBe(true);

        expect(await documentPortfolioService.getObservaciones('doc-1')).toHaveLength(1);
        expect(await documentPortfolioService.getTrazabilidad('doc-1')).toHaveLength(1);
        expect(await documentPortfolioService.getColaboradores('doc-1')).toHaveLength(1);
        expect(await documentPortfolioService.getPortfolioTray({ templateCode: 'PEA_OFICIAL' })).toHaveLength(1);
        expect(await documentPortfolioService.getPortfolioAnalytics({ idPeriodo: 'P1' })).toHaveLength(1);

        const obs = await documentPortfolioService.addObservacion('doc-1', 'Unidad 1', 'Completar objetivos');
        expect(obs.uuid).toBe('obs-2');
        await documentPortfolioService.subsanarObservacion('doc-1', 'obs-2', 'Subsanado');

        const colab = await documentPortfolioService.inviteColaborador('doc-1', '1702');
        expect(colab.id_sigafi_docente).toBe('1702');
        await documentPortfolioService.respondColaboracion('doc-1', true);
    });
});
