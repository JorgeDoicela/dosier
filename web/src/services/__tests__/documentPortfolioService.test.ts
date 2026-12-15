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
    });
});
