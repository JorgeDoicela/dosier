import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockUseAuth = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<any>('react-router-dom');
    return {
        ...actual,
        useParams: () => ({ instanceUuid: 'inst-rev-1' }),
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: () => mockUseAuth(),
}));

vi.mock('../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: vi.fn(), showToast: vi.fn() }),
}));

vi.mock('../../../../api/ConfirmContext', () => ({
    useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../components/Common/GeistSelect', () => ({
    GeistSelect: ({ value, onChange, options = [], placeholder }: any) => (
        <select
            aria-label={placeholder || 'select'}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
        >
            {options.map((o: any) => (
                <option key={String(o.value)} value={String(o.value)}>
                    {o.label}
                </option>
            ))}
        </select>
    ),
}));

const stableRevisionData = {
    resolvedPeaUuid: 'pea-1',
    resolvedInstanceUuid: 'inst-rev-1',
    isPeaDocument: true,
    rawPea: { id_pea: 10, id_asignacion: 20 },
    templateSections: [{ id: 'sec-1', title: 'Sección 1' }],
};

const stableRevisionComments = {
    comments: {
        Objetivo: [{ id: 1, uuid: 'c1', status: 'Pendiente', text: 'Revisar', creadoEn: '', nombreUsuario: 'Coord' }],
    },
    contextualInput: '',
};

const stableRevisionLayout = {
    activeSection: 'sec-1',
    setActiveSection: vi.fn(),
    activeCommentField: 'Objetivo',
    viewMode: 'interactive',
    isRightSidebarOpen: true,
};

vi.mock('../../../../pages/Curriculum/Revision/hooks/useRevisionTecnicaData', () => ({
    useRevisionTecnicaData: () => stableRevisionData,
}));

vi.mock('../../../../pages/Curriculum/Revision/hooks/useRevisionTecnicaComments', () => ({
    useRevisionTecnicaComments: () => stableRevisionComments,
}));

vi.mock('../../../../pages/Curriculum/Revision/hooks/useRevisionTecnicaLayout', () => ({
    useRevisionTecnicaLayout: () => stableRevisionLayout,
}));

vi.mock('../../../../core/cowork/components/CoWorkField', () => ({
    CoWorkField: ({ value, onChange, readOnly, placeholder }: any) => (
        <input
            aria-label={placeholder || 'cowork-field'}
            value={value || ''}
            readOnly={readOnly}
            onChange={(e) => onChange?.(e.target.value)}
        />
    ),
}));

import { PlanAnaliticoMatrixSection } from '../planAnalitico/PlanAnaliticoMatrixSection';
import { PeaSignaturesSection } from '../pea/PeaSignaturesSection';
import { EmailTemplatesSection } from '../../../../pages/Admin/Emails/components/EmailTemplatesSection';
import { useRevisionTecnica } from '../../../../pages/Curriculum/Revision/hooks/useRevisionTecnica';

describe('Secciones, Plantillas de Correo y useRevisionTecnica — Lote 8', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUseAuth.mockReturnValue({
            isAdmin: true,
            isVicerrector: true,
            isCoordAcad: true,
            isCoordCarrera: true,
            user: { id_usuario: 1, nombre: 'Admin' },
        });
    });

    it('cubre PlanAnaliticoMatrixSection: horas, agregar/editar/eliminar unidades y filas', () => {
        const onUpdate = vi.fn();
        const formData = {
            HorasDocencia: 32,
            HorasPractico: 32,
            HorasAutonomo: 32,
            Unidades: [
                {
                    id: 'u1',
                    unitTitle: 'UNIDAD 1: Fundamentos',
                    rows: [
                        {
                            id: 'r1',
                            tema: 'Tema 1',
                            semana: '1',
                            docencia: '2',
                            practico: '2',
                            autonomo: '2',
                            rdaId: 'RDA-1',
                            calificacion: '10',
                        },
                    ],
                },
            ],
        };

        render(
            <PlanAnaliticoMatrixSection
                formData={formData}
                onUpdate={onUpdate}
                readOnly={false}
            />
        );

        fireEvent.change(screen.getByLabelText('Horas Docencia'), { target: { value: '40' } });
        fireEvent.change(screen.getByLabelText('Horas Práctico Experimental'), { target: { value: '30' } });
        fireEvent.change(screen.getByLabelText('Horas Actividades Autónomas'), { target: { value: '26' } });
        expect(onUpdate).toHaveBeenCalledWith('HorasDocencia', 40);

        fireEvent.click(screen.getByRole('button', { name: /\+ Agregar unidad/i }));
        expect(onUpdate).toHaveBeenCalledWith('Unidades', expect.any(Array));

        const addRowBtns = screen.queryAllByRole('button', { name: /\+ Tema|\+ Fila/i });
        if (addRowBtns[0]) fireEvent.click(addRowBtns[0]);

        const addEvalBtns = screen.queryAllByRole('button', { name: /\+ Evaluación/i });
        if (addEvalBtns[0]) fireEvent.click(addEvalBtns[0]);

        const temaInput = screen.queryByDisplayValue('Tema 1');
        if (temaInput) fireEvent.change(temaInput, { target: { value: 'Tema 1 Editado' } });

        const unitTitleInput = screen.queryByDisplayValue('UNIDAD 1: Fundamentos');
        if (unitTitleInput) fireEvent.change(unitTitleInput, { target: { value: 'UNIDAD 1: Editada' } });

        const deleteRowBtns = screen.queryAllByTitle(/Eliminar fila/i);
        if (deleteRowBtns[0]) fireEvent.click(deleteRowBtns[0]);

        const deleteUnitBtns = screen.queryAllByTitle(/Eliminar unidad/i);
        if (deleteUnitBtns[0]) fireEvent.click(deleteUnitBtns[0]);
    });

    it('cubre PeaSignaturesSection para roles distintos, estado aprobado y desbloqueo', () => {
        const onUpdate = vi.fn();
        const formData = {
            Estado: 'Borrador',
            FirmasResponsabilidad: {
                DocenteNombre: 'Ing. Ana Pérez',
                DocenteFecha: '01/06/2026',
                CoordCarreraNombre: 'Ing. Luis Gómez',
                CoordAcadNombre: 'Ing. Carla Ruiz',
                VicerrectorNombre: 'Dr. Freddy Baño',
            },
        };

        const { rerender } = render(
            <PeaSignaturesSection formData={formData} cowork={{} as any} onUpdate={onUpdate} />
        );
        expect(screen.getByText('ELABORADO:')).toBeInTheDocument();
        expect(screen.getByText('01/06/2026')).toBeInTheDocument();

        // Desbloquear campo nombre y confirmar modal
        const unlockOverlays = screen.getAllByTitle('Clic para modificar en este documento');
        fireEvent.click(unlockOverlays[0]);
        const confirmBtn = screen.queryByRole('button', { name: /Confirmar|Desbloquear|Modificar/i });
        if (confirmBtn) fireEvent.click(confirmBtn);

        // Desbloquear fecha
        const unlockDateOverlays = screen.getAllByTitle('Clic para modificar la fecha en este documento');
        fireEvent.click(unlockDateOverlays[0]);

        // Probar con rol no-admin (solo CoordCarrera) y estado Aprobado
        mockUseAuth.mockReturnValue({
            isAdmin: false,
            isVicerrector: false,
            isCoordAcad: false,
            isCoordCarrera: true,
        });
        rerender(
            <PeaSignaturesSection
                formData={{ ...formData, Estado: 'Aprobado' }}
                cowork={{} as any}
                onUpdate={onUpdate}
            />
        );
        expect(screen.getByText('ELABORADO:')).toBeInTheDocument();
    });

    it('cubre EmailTemplatesSection: filtros por categoría/carrera y acciones crear/editar/eliminar', () => {
        const onCreate = vi.fn();
        const onEdit = vi.fn();
        const onDelete = vi.fn().mockResolvedValue(undefined);

        const templates: any[] = [
            { idTemplate: 1, id: 1, nombre: 'Plantilla PEA', codigo: 'PEA_1', categoria: 'PEA_REVISION', idCarrera: 9, asunto: 'Asunto 1', activo: true },
            { idTemplate: 2, id: 2, nombre: 'Plantilla General', codigo: 'GEN_1', categoria: 'GENERAL', idCarrera: null, asunto: 'Asunto 2', activo: true },
        ];

        render(
            <EmailTemplatesSection
                templates={templates}
                carreras={[{ idCarrera: 9, carrera1: 'Software' } as any]}
                canManageTemplates={true}
                canDeleteTemplates={true}
                openCreateTemplateModal={onCreate}
                openEditTemplateModal={onEdit}
                handleDeleteTemplate={onDelete}
            />
        );

        expect(screen.getByText('Plantilla PEA')).toBeInTheDocument();
        expect(screen.getByText('Plantilla General')).toBeInTheDocument();

        // Filtrar por categoría
        fireEvent.change(screen.getByLabelText('Todas las categorías'), { target: { value: 'PEA_REVISION' } });
        expect(screen.getByText('Plantilla PEA')).toBeInTheDocument();
        expect(screen.queryByText('Plantilla General')).not.toBeInTheDocument();

        // Filtrar por carrera
        const selects = screen.getAllByRole('combobox');
        if (selects[1]) {
            fireEvent.change(selects[1], { target: { value: '9' } });
            expect(screen.getByText('Plantilla PEA')).toBeInTheDocument();
        }
    });

    it('cubre useRevisionTecnica: getSafeArray, getFieldCardClasses, renderFieldStatusBadge y handleNavigateBack', () => {
        const { result } = renderHook(() => useRevisionTecnica(), {
            wrapper: ({ children }: { children: React.ReactNode }) => <MemoryRouter>{children}</MemoryRouter>,
        });

        expect(result.current.getSafeArray(null)).toEqual([]);
        expect(result.current.getSafeArray([1, 2])).toEqual([1, 2]);
        expect(result.current.getSafeArray('["a","b"]')).toEqual(['a', 'b']);
        expect(result.current.getSafeArray('invalido')).toEqual([]);

        expect(result.current.getFieldCardClasses('Objetivo')).toContain('!border-[#0070f3]');
        expect(result.current.renderFieldStatusBadge('Objetivo')).not.toBeNull();
        expect(result.current.renderFieldStatusBadge('SinObs')).toBeNull();

        act(() => result.current.handleNavigateBack());
        expect(mockNavigate).toHaveBeenCalledWith('/documentacion', { replace: true });
    });
});
