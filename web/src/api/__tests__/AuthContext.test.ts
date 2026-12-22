import { describe, it, expect, beforeEach } from 'vitest';
import { resolveCanonicalRole } from '../AuthContext';

describe('AuthContext - resolveCanonicalRole', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('purga dosier_active_role residual cuando un usuario no-admin no tiene roles asignados', () => {
        localStorage.setItem('dosier_active_role', 'dosier_admin');

        const resolved = resolveCanonicalRole([], false);

        expect(resolved).toBe('');
        expect(localStorage.getItem('dosier_active_role')).toBeNull();
    });

    it('sobrescribe dosier_active_role residual de admin con el rol real del docente', () => {
        localStorage.setItem('dosier_active_role', 'dosier_admin');

        const resolved = resolveCanonicalRole(['dosier_docente'], false);

        expect(resolved).toBe('dosier_docente');
        expect(localStorage.getItem('dosier_active_role')).toBe('dosier_docente');
    });

    it('selecciona el rol de mayor jerarquia para usuarios no-admin con multiples roles', () => {
        localStorage.setItem('dosier_active_role', 'dosier_admin');

        const resolved = resolveCanonicalRole(['dosier_docente', 'dosier_coord_carrera'], false);

        expect(resolved).toBe('dosier_coord_carrera');
        expect(localStorage.getItem('dosier_active_role')).toBe('dosier_coord_carrera');
    });

    it('permite conservar rol simulado cuando el usuario es administrador', () => {
        localStorage.setItem('dosier_active_role', 'dosier_docente');

        const resolved = resolveCanonicalRole(['dosier_admin'], true);

        expect(resolved).toBe('dosier_docente');
        expect(localStorage.getItem('dosier_active_role')).toBe('dosier_docente');
    });
});
