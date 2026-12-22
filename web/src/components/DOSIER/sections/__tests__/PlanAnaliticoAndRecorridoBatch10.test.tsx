import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const mockUseAuth = vi.fn();

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => mockUseAuth(),
}));

vi.mock('../../../../core/cowork/components/CoWorkField', () => ({
    CoWorkField: ({ name, value, onValueChange, onChange, placeholder }: any) => (
        <input
            aria-label={name || placeholder || 'cowork-field'}
            value={value || ''}
            onChange={(e) => {
                onValueChange?.(e.target.value);
                onChange?.(e.target.value);
            }}
        />
    ),
}));

import { PlanAnaliticoGeneralSection } from '../planAnalitico/PlanAnaliticoGeneralSection';
import { PlanAnaliticoSignaturesSection } from '../planAnalitico/PlanAnaliticoSignaturesSection';
import { PeaSignaturesSection } from '../pea/PeaSignaturesSection';
import {
    cleanDocumentTitle,
    normalizeEstado,
    normalizeTimelineAction,
} from '../../../../pages/Public/components/DocenteRecorridoPanel';

describe('Plan Analítico, PeaSignatures y DocenteRecorridoPanel — Lote 10', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isVicerrector: false,
            isCoordAcad: true,
            isCoordCarrera: true,
        });
    });

    it('cubre todos los onValueChange de PlanAnaliticoGeneralSection', () => {
        const onUpdate = vi.fn();
        render(
            <PlanAnaliticoGeneralSection
                formData={{}}
                cowork={{} as any}
                onUpdate={onUpdate}
                readOnly={false}
            />
        );

        const fields = [
            'CodigoCarrera',
            'NombreAsignatura',
            'Carrera',
            'PeriodoAcademico',
            'Modalidad',
            'Nivel',
            'Creditos',
            'ProfesorResponsable',
            'HorarioTutoria',
            'EmailDocente',
        ];
        for (const f of fields) {
            fireEvent.change(screen.getByLabelText(f), { target: { value: `val-${f}` } });
            expect(onUpdate).toHaveBeenCalledWith(f, `val-${f}`);
        }
    });

    it('cubre todos los onValueChange de PlanAnaliticoSignaturesSection', () => {
        const onUpdate = vi.fn();
        render(
            <PlanAnaliticoSignaturesSection
                formData={{}}
                cowork={{} as any}
                onUpdate={onUpdate}
                readOnly={false}
            />
        );

        const fields = [
            'FirmaElaboradoDocente',
            'FirmaRevisadoCoord',
            'FirmaAprobadoAcad',
            'FirmaElaboradoFecha',
            'FirmaRevisadoFecha',
            'FirmaAprobadoFecha',
        ];
        for (const f of fields) {
            fireEvent.change(screen.getByLabelText(f), { target: { value: `v-${f}` } });
            expect(onUpdate).toHaveBeenCalledWith(f, `v-${f}`);
        }
    });

    it('cubre canRoleEditCard en PeaSignaturesSection para CoordAcad, CoordCarrera y Vicerrector sin admin', () => {
        const onUpdate = vi.fn();
        const formData = { Estado: 'Borrador', FirmasResponsabilidad: {} };

        // CoordAcad + CoordCarrera (sin admin ni vicerrector)
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isVicerrector: false,
            isCoordAcad: true,
            isCoordCarrera: true,
        });
        const { rerender } = render(
            <PeaSignaturesSection formData={formData} cowork={{} as any} onUpdate={onUpdate} />
        );
        expect(screen.getByText('ELABORADO:')).toBeInTheDocument();

        // Vicerrector sin admin
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isVicerrector: true,
            isCoordAcad: false,
            isCoordCarrera: false,
        });
        rerender(<PeaSignaturesSection formData={formData} cowork={{} as any} onUpdate={onUpdate} />);
        expect(screen.getByText('ELABORADO:')).toBeInTheDocument();
    });

    it('cubre todos los casos de cleanDocumentTitle, normalizeEstado y normalizeTimelineAction', () => {
        expect(cleanDocumentTitle('CUSTOM_CODE_NAME')).toBe('Custom code name');
        expect(cleanDocumentTitle('')).toBe('Documento institucional');
        expect(cleanDocumentTitle('---', 'PEA_OFICIAL')).toBe('Programa de Estudio de la Asignatura (PEA)');

        expect(normalizeEstado('revisadocoord')).toBe('Revisado por Coordinación');
        expect(normalizeEstado('revisadoacad')).toBe('Revisado por Coord. Académica');
        expect(normalizeEstado('firmado')).toBe('Firmado');
        expect(normalizeEstado('finalizado')).toBe('Finalizado');
        expect(normalizeEstado('publicado')).toBe('Publicado');
        expect(normalizeEstado('archivado')).toBe('Archivado');
        expect(normalizeEstado('Personalizado')).toBe('Personalizado');
        expect(normalizeEstado('')).toBe('Borrador');

        const baseEv: any = { fecha: '2026-06-01', tipo: 'TRAZABILIDAD_PEA', documento_uuid: 'u1', documento_titulo: 'T', actor: 'A' };
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: EnRevision -> Borrador' })).toBe('Devuelto a borrador');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: EnRevision -> RevisadoCoord' })).toBe('Revisado por Coordinación de Carrera');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: RevisadoCoord -> RevisadoAcad' })).toBe('Revisado por Coordinación Académica');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: EnRevision -> Observado' })).toBe('Devuelto con observaciones');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: RevisadoAcad -> Aprobado' })).toBe('Documento aprobado');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: Aprobado -> Firmado' })).toBe('Documento firmado');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Cambio de estado: Aprobado -> Archivado' })).toBe('Actualizado a Archivado');
        expect(normalizeTimelineAction({ ...baseEv, accion: 'Acción personalizada' })).toBe('Acción personalizada');
        expect(normalizeTimelineAction({ ...baseEv, accion: '' })).toBe('Actualización registrada');
    });
});
