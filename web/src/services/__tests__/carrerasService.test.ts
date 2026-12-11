import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../api/axios_config';
import {
    getCarrerasInstitucionales,
    invalidateCarrerasCache,
    CARRERAS_CHANGED_EVENT
} from '../carrerasService';

vi.mock('../../api/axios_config', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn()
    }
}));

describe('carrerasService — SSOT y caché compartida', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        invalidateCarrerasCache(false);
    });

    it('deduplica llamadas concurrentes y filtra inactivas por defecto', async () => {
        (api.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
            data: [
                { id_carrera: 9, carrera1: 'Desarrollo de Software', codigo_cases: 'SOF-01', activa: true },
                { id_carrera: 19, carrera1: 'Gastronomía', alias_carrera: 'GAS', activa: true },
                { id_carrera: 25, carrera1: 'Carrera Inactiva', alias_carrera: 'INA', activa: false }
            ]
        });

        const [activas1, activas2, todas] = await Promise.all([
            getCarrerasInstitucionales(),
            getCarrerasInstitucionales(),
            getCarrerasInstitucionales({ incluirInactivas: true })
        ]);

        expect(api.get).toHaveBeenCalledTimes(1);
        expect(api.get).toHaveBeenCalledWith('/catalogs/carreras');
        expect(activas1).toHaveLength(2);
        expect(activas2).toHaveLength(2);
        expect(activas1[1].codigo_oficial).toBe('GAS');
        expect(todas).toHaveLength(3);
    });

    it('invalida la caché compartida, emite evento y consulta datos frescos', async () => {
        (api.get as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({
                data: [{ id_carrera: 9, carrera1: 'Software', activa: true }]
            })
            .mockResolvedValueOnce({
                data: [
                    { id_carrera: 9, carrera1: 'Software', activa: true },
                    { id_carrera: 30, carrera1: 'Nueva Carrera', activa: true }
                ]
            });

        const listener = vi.fn();
        window.addEventListener(CARRERAS_CHANGED_EVENT, listener);

        const antes = await getCarrerasInstitucionales();
        expect(antes).toHaveLength(1);

        invalidateCarrerasCache();
        expect(listener).toHaveBeenCalledTimes(1);

        const despues = await getCarrerasInstitucionales();
        expect(despues).toHaveLength(2);
        expect(api.get).toHaveBeenCalledTimes(2);

        window.removeEventListener(CARRERAS_CHANGED_EVENT, listener);
    });
});
