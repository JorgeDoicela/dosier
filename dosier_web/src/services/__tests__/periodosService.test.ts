import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../api/axios_config';
import {
    getPeriodosAcademicos,
    getPeriodoActivo,
    invalidatePeriodosCache,
    PERIODOS_CHANGED_EVENT
} from '../periodosService';
import emailService from '../emailService';

vi.mock('../../api/axios_config', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        delete: vi.fn()
    }
}));

describe('periodosService — SSOT y caché compartida', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        invalidatePeriodosCache(false);
    });

    it('deduplica peticiones concurrentes y deriva getPeriodoActivo sin segunda llamada HTTP', async () => {
        (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            data: [
                { id_periodo: 'OCT2026', detalle: 'OCTUBRE 2026', es_activo: true },
                { id_periodo: 'ABR2026', detalle: 'ABRIL 2026', es_activo: false }
            ]
        });

        const [lista1, lista2, activo] = await Promise.all([
            getPeriodosAcademicos(),
            getPeriodosAcademicos(),
            getPeriodoActivo()
        ]);

        expect(api.get).toHaveBeenCalledTimes(1);
        expect(api.get).toHaveBeenCalledWith('/docente-asignaturas/periodos');
        expect(lista1).toHaveLength(2);
        expect(lista2).toHaveLength(2);
        expect(activo?.id_periodo).toBe('OCT2026');
    });

    it('invalida la caché compartida, notifica evento de dominio y consulta datos frescos', async () => {
        (api.get as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({
                data: [{ id_periodo: 'OCT2026', detalle: 'OCTUBRE 2026', es_activo: true }]
            })
            .mockResolvedValueOnce({
                data: [{ id_periodo: 'ENE2027', detalle: 'ENERO 2027', es_activo: true }]
            });

        const listener = vi.fn();
        window.addEventListener(PERIODOS_CHANGED_EVENT, listener);

        const primero = await getPeriodoActivo();
        expect(primero?.id_periodo).toBe('OCT2026');

        invalidatePeriodosCache();
        expect(listener).toHaveBeenCalledTimes(1);

        const segundo = await getPeriodoActivo();
        expect(segundo?.id_periodo).toBe('ENE2027');
        expect(api.get).toHaveBeenCalledTimes(2);

        window.removeEventListener(PERIODOS_CHANGED_EVENT, listener);
    });

    it('emailService.getPeriodos reutiliza el SSOT cacheado sin consultar /catalogs/periodos', async () => {
        (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            data: [
                { id_periodo: 'OCT2026', detalle: 'OCTUBRE 2026', es_activo: true, fecha_inicial: '2026-10-01' }
            ]
        });

        await getPeriodosAcademicos();
        const periodosEmail = await emailService.getPeriodos();

        expect(api.get).toHaveBeenCalledTimes(1);
        expect(api.get).toHaveBeenCalledWith('/docente-asignaturas/periodos');
        expect(periodosEmail).toHaveLength(1);
        expect(periodosEmail[0].idPeriodo).toBe('OCT2026');
        expect(periodosEmail[0].activo).toBe(true);
    });
});
