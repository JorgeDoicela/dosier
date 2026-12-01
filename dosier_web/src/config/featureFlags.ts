/**
 * Feature flags de interfaz de DOSIER.
 * Permiten habilitar o deshabilitar módulos en la UI preservando el código base.
 */

/**
 * Habilita la interfaz de Firma Electrónica Avanzada (.p12 / FirmaEC) y su
 * consentimiento específico. Por defecto desactivada: DOSIER opera únicamente
 * con Firma Institucional DOSIER.
 *
 * Para reactivarla sin modificar código, definir VITE_ENABLE_P12_SIGNATURE=true.
 */
export const ENABLE_P12_ELECTRONIC_SIGNATURE =
    import.meta.env.VITE_ENABLE_P12_SIGNATURE === 'true';
