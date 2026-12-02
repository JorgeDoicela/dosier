import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../api/AuthContext';
import { Loader2, AlertTriangle } from 'lucide-react';

const decodeJwtPayload = (token: string): Record<string, any> | null => {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
        return JSON.parse(atob(padded));
    } catch {
        return null;
    }
};

const MicrosoftCallback = () => {
    const { loginWithMicrosoft } = useAuth();
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);
    const processedRef = useRef(false);

    useEffect(() => {
        if (processedRef.current) return;
        processedRef.current = true;

        const processCallback = async () => {
            try {
                // Parse hash params (OIDC response_mode=fragment)
                const hash = window.location.hash;
                const search = window.location.search;

                // Limpiar inmediatamente el token del historial del navegador
                if (hash || search) {
                    window.history.replaceState(null, '', window.location.pathname);
                }

                let idToken: string | null = null;
                let returnedState: string | null = null;
                let errorDescription: string | null = null;

                if (hash) {
                    const params = new URLSearchParams(hash.substring(1));
                    idToken = params.get('id_token');
                    returnedState = params.get('state');
                    errorDescription = params.get('error_description') || params.get('error');
                } else if (search) {
                    const params = new URLSearchParams(search);
                    idToken = params.get('id_token');
                    returnedState = params.get('state');
                    errorDescription = params.get('error_description') || params.get('error');
                }

                const expectedState = sessionStorage.getItem('microsoft_oauth_state');
                const expectedNonce = sessionStorage.getItem('microsoft_oauth_nonce');
                sessionStorage.removeItem('microsoft_oauth_state');
                sessionStorage.removeItem('microsoft_oauth_nonce');

                if (errorDescription) {
                    throw new Error(errorDescription);
                }

                if (!expectedState || !returnedState || returnedState !== expectedState) {
                    throw new Error('La solicitud de autenticación de Microsoft no coincide con la sesión iniciada (state inválido). Intente nuevamente.');
                }

                if (!idToken) {
                    throw new Error('No se recibió ningún token de autenticación de Microsoft.');
                }

                const payload = decodeJwtPayload(idToken);
                if (!payload || (expectedNonce && payload.nonce !== expectedNonce)) {
                    throw new Error('El token recibido de Microsoft no corresponde a la solicitud actual (nonce inválido). Intente nuevamente.');
                }

                // Call backend authentication
                const user = await loginWithMicrosoft(idToken);
                
                // Redirect user based on role
                let target = '/dashboard';
                const roles = (user.roles || [user.role] || []).map((r: string) => r.toLowerCase());
                const isAdmin = user.administrador || roles.includes('dosier_admin');
                const isDocente = roles.includes('dosier_docente');

                if (isAdmin) target = '/usuarios';
                else if (isDocente) target = '/documentacion/mis-proyectos';

                navigate(target, { replace: true });
            } catch (err: any) {
                console.error("Microsoft Authentication Error:", err);
                const msg = err.response?.data?.message || err.message || "Error al autenticar con Microsoft.";
                setError(msg);
            }
        };

        processCallback();
    }, [loginWithMicrosoft, navigate]);

    return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-bg-deep transition-colors duration-500 overflow-hidden relative">
            <div className="w-full max-w-[420px] space-y-8 relative z-20 animate-fade-up">
                <div className="flex flex-col items-center space-y-6">
                    <img
                        src={`${import.meta.env.BASE_URL}logo_blanco.png`}
                        alt="DOSIER Logo"
                        className="h-16 w-auto object-contain"
                    />
                    <div className="text-center space-y-1">
                        <h1 className="text-2xl font-semibold tracking-tight text-text-main">
                            Autenticación Microsoft
                        </h1>
                        <p className="text-[11px] text-text-dim font-medium uppercase tracking-wider">
                            Procesando credenciales institucionales
                        </p>
                    </div>
                </div>

                <div className="bento-card static p-8 border border-border-thin bg-surface rounded-2xl space-y-6">
                    {error ? (
                        <div className="space-y-4 text-center animate-in fade-in">
                            <div className="mx-auto flex items-center justify-center text-error">
                                <AlertTriangle size={24} />
                            </div>
                            <h3 className="text-sm font-semibold text-text-main uppercase">Error de Acceso</h3>
                            <p className="text-xs text-text-dim leading-relaxed">
                                {error}
                            </p>
                            <Link 
                                to="/login" 
                                state={{ error }} 
                                replace 
                                className="btn-vercel-secondary w-full h-11 flex items-center justify-center no-underline cursor-pointer"
                            >
                                Volver al Inicio de Sesión
                            </Link>
                        </div>
                    ) : (
                        <div className="py-12 flex flex-col items-center justify-center space-y-4">
                            <Loader2 className="animate-spin text-text-main" size={40} />
                            <p className="text-xs text-text-dim font-semibold uppercase tracking-wider">
                                Validando sesión institucional...
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MicrosoftCallback;
