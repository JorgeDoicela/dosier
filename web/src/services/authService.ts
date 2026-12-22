import api from '../api/axios_config';

// ─────────────────────────────────────────────────────────────
//  Servicio de Autenticación y Credenciales
// ─────────────────────────────────────────────────────────────

export const authService = {
    /**
     * Obtiene los datos del perfil y roles del usuario autenticado en la sesión activa.
     */
    getMe: (): Promise<any> =>
        api.get('/auth/me').then(r => r.data),

    /**
     * Inicia sesión con credenciales tradicionales de usuario y contraseña.
     */
    login: (credentials: any): Promise<any> =>
        api.post('/auth/login', credentials).then(r => r.data),

    /**
     * Inicia sesión institucional federada mediante token de Microsoft Azure AD / Entra ID.
     */
    loginWithMicrosoft: (idToken: string): Promise<any> =>
        api.post('/auth/microsoft-login', { id_token: idToken }).then(r => r.data),

    /**
     * Cierra la sesión activa en el servidor e invalida la cookie o estado.
     */
    logout: (): Promise<void> =>
        api.post('/auth/logout').then(() => undefined),
};

export default authService;
