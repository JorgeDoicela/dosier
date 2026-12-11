import { describe, it, expect } from 'vitest';
import {
    normalizePeaStatus,
    resolveRoleKey,
    isPeaBorrador,
    isPeaEnRevision,
    isPeaAvalado,
    isPeaLegalizado,
    isPeaPropio,
    isPeaPendienteParaRol,
    isPeaAprobadoParaRol,
    isPeaRezagado,
    getPeaNavegacion,
    getPeaMetricsForRole,
    filterPeasByWorkflowTab,
    getPeaStatusDescriptor,
    formatModalidad
} from '../peaStatusWorkflow';

describe('Dominio Curricular: Reglas de Negocio Centrales del PEA (ISTPET)', () => {
    describe('resolveRoleKey — Resolución canónica de rol', () => {
        it('resuelve correctamente a partir de strings y códigos RBAC', () => {
            expect(resolveRoleKey('dosier_admin')).toBe('dosier_admin');
            expect(resolveRoleKey('admin')).toBe('dosier_admin');
            expect(resolveRoleKey('dosier_vicerrector')).toBe('dosier_vicerrector');
            expect(resolveRoleKey('dosier_coord_acad')).toBe('dosier_coord_acad');
            expect(resolveRoleKey('dosier_coord_carrera')).toBe('dosier_coord_carrera');
            expect(resolveRoleKey('dosier_docente')).toBe('dosier_docente');
            expect(resolveRoleKey(null)).toBe('dosier_docente');
        });

        it('resuelve correctamente a partir del objeto de flags useAuth()', () => {
            expect(resolveRoleKey({ isAdmin: true })).toBe('dosier_admin');
            expect(resolveRoleKey({ isVicerrector: true })).toBe('dosier_vicerrector');
            expect(resolveRoleKey({ isCoordAcad: true })).toBe('dosier_coord_acad');
            expect(resolveRoleKey({ isCoordCarrera: true })).toBe('dosier_coord_carrera');
            expect(resolveRoleKey({ isDocente: true })).toBe('dosier_docente');
        });
    });

    describe('normalizePeaStatus — Normalización de estados', () => {
        it('normaliza strings con espacios o variaciones', () => {
            expect(normalizePeaStatus('en_revision')).toBe('EnRevision');
            expect(normalizePeaStatus('EN REVISION')).toBe('EnRevision');
            expect(normalizePeaStatus('revisado_coord')).toBe('RevisadoCoord');
            expect(normalizePeaStatus('revisado_acad')).toBe('RevisadoAcad');
            expect(normalizePeaStatus('aprobado')).toBe('Aprobado');
            expect(normalizePeaStatus('publicado')).toBe('Publicado');
            expect(normalizePeaStatus('no_iniciado')).toBe('NoIniciado');
            expect(normalizePeaStatus('')).toBe('Borrador');
            expect(normalizePeaStatus(undefined)).toBe('Borrador');
        });
    });

    describe('isPeaPropio — Regla unificada de autoría docente', () => {
        const user = {
            id_sigafi: '1720477031',
            nombre_completo: 'Carlos Enrique Valencia Llerena'
        };

        it('identifica autoría por id_sigafi', () => {
            const pea = { id_docente_elaborador: '1720477031', nombre_docente_elaborador: 'Otro Nombre' };
            expect(isPeaPropio(pea, user)).toBe(true);
        });

        it('identifica autoría por nombre completo si no coincide id', () => {
            const pea = { id_docente_elaborador: '9999999999', nombre_docente_elaborador: 'carlos enrique valencia llerena' };
            expect(isPeaPropio(pea, user)).toBe(true);
        });

        it('retorna false si no coincide ni id ni nombre', () => {
            const pea = { id_docente_elaborador: '1752531192', nombre_docente_elaborador: 'Christian Castro' };
            expect(isPeaPropio(pea, user)).toBe(false);
        });
    });

    describe('isPeaPendienteParaRol — Regla de pendientes según rol', () => {
        it('Coordinación Académica solo tiene pendiente RevisadoCoord', () => {
            expect(isPeaPendienteParaRol('RevisadoCoord', 'dosier_coord_acad')).toBe(true);
            expect(isPeaPendienteParaRol('EnRevision', 'dosier_coord_acad')).toBe(false);
            expect(isPeaPendienteParaRol('RevisadoAcad', 'dosier_coord_acad')).toBe(false);
            expect(isPeaPendienteParaRol('Borrador', 'dosier_coord_acad')).toBe(false);
        });

        it('Vicerrectorado solo tiene pendiente RevisadoAcad', () => {
            expect(isPeaPendienteParaRol('RevisadoAcad', 'dosier_vicerrector')).toBe(true);
            expect(isPeaPendienteParaRol('RevisadoCoord', 'dosier_vicerrector')).toBe(false);
            expect(isPeaPendienteParaRol('Aprobado', 'dosier_vicerrector')).toBe(false);
        });

        it('Coordinación de Carrera tiene pendiente EnRevision y Corregido', () => {
            expect(isPeaPendienteParaRol('EnRevision', 'dosier_coord_carrera')).toBe(true);
            expect(isPeaPendienteParaRol('Observado', 'dosier_coord_carrera')).toBe(false);
            expect(isPeaPendienteParaRol('Corregido', 'dosier_coord_carrera')).toBe(true);
            expect(isPeaPendienteParaRol('RevisadoCoord', 'dosier_coord_carrera')).toBe(false);
            expect(isPeaPendienteParaRol('Borrador', 'dosier_coord_carrera')).toBe(false);
        });

        it('Docente tiene pendiente Borrador, NoIniciado y Observado', () => {
            expect(isPeaPendienteParaRol('Borrador', 'dosier_docente')).toBe(true);
            expect(isPeaPendienteParaRol('NoIniciado', 'dosier_docente')).toBe(true);
            expect(isPeaPendienteParaRol('Observado', 'dosier_docente')).toBe(true);
            expect(isPeaPendienteParaRol('EnRevision', 'dosier_docente')).toBe(false);
        });

        it('Admin tiene pendiente cualquier etapa activa de revisión', () => {
            expect(isPeaPendienteParaRol('EnRevision', 'dosier_admin')).toBe(true);
            expect(isPeaPendienteParaRol('RevisadoCoord', 'dosier_admin')).toBe(true);
            expect(isPeaPendienteParaRol('RevisadoAcad', 'dosier_admin')).toBe(true);
            expect(isPeaPendienteParaRol('Aprobado', 'dosier_admin')).toBe(false);
        });
    });

    describe('isPeaAprobadoParaRol — Regla de aprobados según rol', () => {
        it('para Coordinación Académica, RevisadoCoord NO es aprobado', () => {
            expect(isPeaAprobadoParaRol('RevisadoCoord', 'dosier_coord_acad')).toBe(false);
            expect(isPeaAprobadoParaRol('RevisadoAcad', 'dosier_coord_acad')).toBe(true);
            expect(isPeaAprobadoParaRol('Aprobado', 'dosier_coord_acad')).toBe(true);
        });

        it('para Carrera, RevisadoCoord SI es aprobado (ya dictaminó)', () => {
            expect(isPeaAprobadoParaRol('RevisadoCoord', 'dosier_coord_carrera')).toBe(true);
            expect(isPeaAprobadoParaRol('EnRevision', 'dosier_coord_carrera')).toBe(false);
        });

        it('para Vicerrectorado y Admin, solo Aprobado o Publicado', () => {
            expect(isPeaAprobadoParaRol('RevisadoAcad', 'dosier_vicerrector')).toBe(false);
            expect(isPeaAprobadoParaRol('Aprobado', 'dosier_vicerrector')).toBe(true);
            expect(isPeaAprobadoParaRol('Publicado', 'dosier_vicerrector')).toBe(true);
        });
    });

    describe('getPeaNavegacion — Enrutamiento y acción institucional', () => {
        const user = { id_sigafi: '1720477031', nombre_completo: 'Carlos Valencia' };

        it('enruta a editor workspace si la asignatura es propia', () => {
            const peaPropio = {
                uuid: 'uuid-123',
                estado: 'Borrador',
                id_docente_elaborador: '1720477031'
            };
            const nav = getPeaNavegacion(peaPropio, user, 'dosier_docente');
            expect(nav.esEdicionPropia).toBe(true);
            expect(nav.url).toBe('/documentacion/mis-proyectos/workspace/pea-oficial/uuid-123?edit=pea-oficial');
            expect(nav.actionLabel).toBe('Continuar PEA');
        });

        it('enruta a mesa de revisión si es supervisor revisando materia de terceros', () => {
            const peaTercero = {
                uuid: 'uuid-456',
                estado: 'RevisadoCoord',
                id_docente_elaborador: '0604114280'
            };
            const nav = getPeaNavegacion(peaTercero, user, 'dosier_coord_acad');
            expect(nav.esEdicionPropia).toBe(false);
            expect(nav.url).toBe('/documentacion/revision-tecnica/uuid-456');
            expect(nav.actionLabel).toBe('Aprobación Académica');
        });
    });

    describe('getPeaMetricsForRole — Consistencia matemática entre vistas', () => {
        const peas = [
            { id_pea: 1, estado: 'RevisadoCoord', id_docente_elaborador: '1720477031', firma_docente: 'firma' },
            { id_pea: 2, estado: 'Borrador', id_docente_elaborador: '1752531192', firma_docente: null },
            { id_pea: 3, estado: 'Borrador', id_docente_elaborador: '1752531192', firma_docente: null },
            { id_pea: 4, estado: 'Aprobado', id_docente_elaborador: '0604114280', firma_docente: 'firma' },
        ];
        const userCastro = { id_sigafi: '1752531192', nombre_completo: 'Christian Castro' };

        it('calcula métricas exactas para Coordinación Académica', () => {
            const metrics = getPeaMetricsForRole(peas, 'dosier_coord_acad', userCastro);
            expect(metrics.total).toBe(4);
            expect(metrics.pendientes).toBe(1); // RevisadoCoord
            expect(metrics.aprobados).toBe(1); // Aprobado
            expect(metrics.enElaboracion).toBe(2); // Los 2 borradores
            expect(metrics.misMateriasCount).toBe(2); // Las 2 de Castro
            expect(metrics.misPendientesCount).toBe(2);
            expect(metrics.rezagadosCount).toBe(2);
        });
    });
});

