import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../api/axios_config';
import { authService } from '../authService';

vi.mock('../../api/axios_config', () => ({
    default: {
        post: vi.fn(),
        get: vi.fn(),
        put: vi.fn(),
        delete: vi.fn()
    }
}));

describe('authService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('sesión institucional', () => {
        it('getMe debe invocar /auth/me vía GET', async () => {
            const mockMe = { data: { id_referencia: '123', nombre_completo: 'Test User' } };
            (api.get as any).mockResolvedValueOnce(mockMe);

            const result = await authService.getMe();
            expect(api.get).toHaveBeenCalledWith('/auth/me');
            expect(result).toEqual(mockMe.data);
        });

        it('login debe invocar /auth/login vía POST con credenciales', async () => {
            const mockLoginRes = { data: { id_referencia: '123', roles: ['dosier_docente'] } };
            (api.post as any).mockResolvedValueOnce(mockLoginRes);

            const credentials = { usuario: 'docente', password: '123' };
            const result = await authService.login(credentials);
            expect(api.post).toHaveBeenCalledWith('/auth/login', credentials);
            expect(result).toEqual(mockLoginRes.data);
        });

        it('loginWithMicrosoft debe enviar el id_token en snake_case a /auth/microsoft-login', async () => {
            const mockRes = { data: { id_referencia: 'ms-1' } };
            (api.post as any).mockResolvedValueOnce(mockRes);

            const result = await authService.loginWithMicrosoft('ms-jwt-token');
            expect(api.post).toHaveBeenCalledWith('/auth/microsoft-login', { id_token: 'ms-jwt-token' });
            expect(result).toEqual(mockRes.data);
        });

        it('logout debe invocar /auth/logout vía POST', async () => {
            (api.post as any).mockResolvedValueOnce({ data: {} });

            await authService.logout();
            expect(api.post).toHaveBeenCalledWith('/auth/logout');
        });
    });
});
