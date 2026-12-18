import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
    DocenteRecorridoPanel,
    cleanDocumentTitle,
    normalizeEstado,
    normalizeTimelineAction,
} from '../DocenteRecorridoPanel';
import { verificationService } from '../../../../services/verificationService';
import { carrerasService } from '../../../../services/carrerasService';
import { useAuth } from '../../../../api/AuthContext';
import { usePeriodosAcademicos } from '../../../../hooks/usePeriodosAcademicos';

vi.mock('../../../../services/verificationService', () => ({
    verificationService: {
        buscarDocentes: vi.fn(),
        obtenerRecorridoDocente: vi.fn(),
        verifyDocument: vi.fn(),
    },
}));

vi.mock('../../../../services/carrerasService', () => ({
    carrerasService: {
        getCarrerasInstitucionales: vi.fn(),
    },
}));

vi.mock('../../../../api/AuthContext', () => ({
    useAuth: vi.fn(),
}));

vi.mock('../../../../hooks/usePeriodosAcademicos', () => ({
    usePeriodosAcademicos: vi.fn(),
}));

describe('DocenteRecorridoPanel — helpers de normalización', () => {
    it('limpia códigos de asignatura, prefijos numéricos y códigos crudos de plantillas', () => {
        expect(cleanDocumentTitle('GTH-09-01 · MATEMATICAS')).toBe('MATEMATICAS');
        expect(cleanDocumentTitle('SOF-00-03 · FUNDAMENTOS DE PROGRAMACION')).toBe('FUNDAMENTOS DE PROGRAMACION');
        expect(cleanDocumentTitle('SEGUIMIENTO_TUTORIAS —', 'SEGUIMIENTO_TUTORIAS')).toBe('Seguimiento de Tutorías Académicas');
        expect(cleanDocumentTitle('PLAN_ANALITICO —', 'PLAN_ANALITICO')).toBe('Plan Analítico');
        expect(cleanDocumentTitle('2. Formato Plan Analítico 2026', 'PLAN_ANALITICO')).toBe('Plan Analítico 2026');
    });

    it('normaliza estados en inglés y español a etiquetas claras', () => {
        expect(normalizeEstado('Draft')).toBe('Borrador');
        expect(normalizeEstado('InReview')).toBe('En revisión');
        expect(normalizeEstado('Approved')).toBe('Aprobado');
        expect(normalizeEstado('Observed')).toBe('Observado');
    });

    it('normaliza acciones de transición sin errores de regex', () => {
        expect(
            normalizeTimelineAction({
                fecha: '2026-12-16T21:40:00Z',
                tipo: 'TRAZABILIDAD_PEA',
                documento_uuid: 'u1',
                documento_titulo: 'MATEMATICAS',
                accion: 'Cambio de estado: Nuevo → Borrador',
                actor: 'Sistema DOSIER',
            })
        ).toBe('Documento iniciado');

        expect(
            normalizeTimelineAction({
                fecha: '2026-12-16T21:45:00Z',
                tipo: 'TRAZABILIDAD_PEA',
                documento_uuid: 'u1',
                documento_titulo: 'MATEMATICAS',
                accion: 'Cambio de estado: Borrador -> EnRevision',
                actor: 'Carlos Valencia',
            })
        ).toBe('Enviado a revisión');
    });
});

describe('DocenteRecorridoPanel — interfaz y flujos', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (usePeriodosAcademicos as any).mockReturnValue({
            periodos: [{ id_periodo: 'OCT2026', nombre: 'OCTUBRE 2026 - MARZO 2027' }],
            periodoActivo: { id_periodo: 'OCT2026', nombre: 'OCTUBRE 2026 - MARZO 2027' },
        });
        (carrerasService.getCarrerasInstitucionales as any).mockResolvedValue([
            { id_carrera: 1, nombre: 'Desarrollo de Software', codigo_oficial: 'DS', activa: true },
        ]);
    });

    it('en modo docente muestra folio unificado, deduplica borradores y eventos, y oculta códigos internos', async () => {
        (useAuth as any).mockReturnValue({
            user: { id_sigafi: '1720000001', nombre_completo: 'VALENCIA CARLOS' },
            activeRole: 'dosier_docente',
            isAdmin: false,
            isCoordCarrera: false,
            isCoordAcad: false,
            isVicerrector: false,
        });

        (verificationService.obtenerRecorridoDocente as any).mockResolvedValue({
            docente: {
                id_profesor: '1720000001',
                nombre_completo: 'VALENCIA LLERENA CARLOS ENRIQUE',
                rol_principal: 'Docente',
                total_asignaturas: 2,
                total_documentos: 3,
                total_firmas: 1,
                carreras: ['DESARROLLO DE SOFTWARE'],
            },
            asignaturas: [],
            documentos: [
                {
                    tipo_origen: 'PEA',
                    documento_uuid: 'pea-1',
                    titulo: 'GTH-09-01 · MATEMATICAS',
                    codigo_plantilla: 'PEA_OFICIAL',
                    estado: 'Borrador',
                    carrera: 'DESARROLLO DE SOFTWARE',
                    periodo: 'OCT2026',
                    traceability_code: 'DOSIER-PEA-2026-668C4E56',
                    fecha_creacion: '2026-12-16T21:40:00Z',
                    fecha_actualizacion: '2026-12-16T21:40:00Z',
                    firmas: [],
                },
                {
                    tipo_origen: 'PEA',
                    documento_uuid: 'pea-2',
                    titulo: 'GTH-09-01 · MATEMATICAS',
                    codigo_plantilla: 'PEA_OFICIAL',
                    estado: 'Borrador',
                    carrera: 'DESARROLLO DE SOFTWARE',
                    periodo: 'OCT2026',
                    fecha_creacion: '2026-12-16T21:40:00Z',
                    fecha_actualizacion: '2026-12-16T21:40:00Z',
                    firmas: [],
                },
                {
                    tipo_origen: 'INSTANCIA',
                    documento_uuid: 'inst-1',
                    entity_uuid: 'ent-1',
                    titulo: 'SEGUIMIENTO_TUTORIAS —',
                    asignatura: 'SGBD I',
                    codigo_plantilla: 'SEGUIMIENTO_TUTORIAS',
                    estado: 'Approved',
                    carrera: 'DESARROLLO DE SOFTWARE',
                    periodo: 'OCT2026',
                    fecha_creacion: '2026-12-16T22:00:00Z',
                    fecha_actualizacion: '2026-12-16T22:00:00Z',
                    firmas: [
                        {
                            firma_code: 'DFRM-2026-AAA111',
                            firmante_nombre: 'CARLOS VALENCIA',
                            firmante_rol: 'Docente',
                            fecha_firma: '2026-12-16T22:05:00Z',
                            es_valida: true,
                        },
                    ],
                },
            ],
            recorrido: [
                {
                    fecha: '2026-12-16T21:40:00Z',
                    tipo: 'TRAZABILIDAD_PEA',
                    documento_uuid: 'pea-1',
                    documento_titulo: 'GTH-09-01 · MATEMATICAS',
                    accion: 'Cambio de estado: Nuevo → Borrador',
                    actor: 'Sistema DOSIER',
                    detalle: 'Creación inicial del PEA desde asignación de SIGAFI',
                },
                {
                    fecha: '2026-12-16T21:40:10Z',
                    tipo: 'TRAZABILIDAD_PEA',
                    documento_uuid: 'pea-2',
                    documento_titulo: 'GTH-09-01 · MATEMATICAS',
                    accion: 'Cambio de estado: Nuevo → Borrador',
                    actor: 'Sistema DOSIER',
                    detalle: 'Creación inicial del PEA desde asignación de SIGAFI',
                },
            ],
        });

        const onVerifyCode = vi.fn();
        render(
            <MemoryRouter>
                <DocenteRecorridoPanel onVerifyCode={onVerifyCode} />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('MATEMATICAS')).toBeInTheDocument();
        });

        // No deben aparecer códigos internos ni estado en inglés
        expect(screen.queryByText(/GTH-09-01/)).not.toBeInTheDocument();
        expect(screen.queryByText(/DOSIER-PEA-2026-668C4E56/)).not.toBeInTheDocument();
        expect(screen.queryByText(/SEGUIMIENTO_TUTORIAS/)).not.toBeInTheDocument();
        expect(screen.queryByText('Draft')).not.toBeInTheDocument();

        // Debe aparecer la instancia limpia y el botón de verificar firma
        expect(screen.getByText('Seguimiento de Tutorías Académicas')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Verificar firma'));
        expect(onVerifyCode).toHaveBeenCalledWith('DFRM-2026-AAA111');

        // Filtro por estado "Aprobados" oculta el borrador de MATEMATICAS
        fireEvent.click(screen.getByRole('button', { name: 'Aprobados' }));
        expect(screen.queryByText('MATEMATICAS')).not.toBeInTheDocument();
        expect(screen.getByText('Seguimiento de Tutorías Académicas')).toBeInTheDocument();

        // Pestaña Recorrido cronológico deduplicada y sin jerga técnica
        fireEvent.click(screen.getByRole('button', { name: /Recorrido cronológico \(1\)/ }));
        expect(screen.getByText('Documento iniciado')).toBeInTheDocument();
        expect(screen.queryByText(/SIGAFI/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Sistema DOSIER/)).not.toBeInTheDocument();
    });

    it('en modo supervisor carga lista de personas (docentes y autoridades) y permite filtrar por carrera', async () => {
        (useAuth as any).mockReturnValue({
            user: { id_usuario: 1, nombre_completo: 'ADMIN DOSIER' },
            activeRole: 'dosier_admin',
            isAdmin: true,
            isCoordCarrera: false,
            isCoordAcad: false,
            isVicerrector: false,
        });

        (verificationService.buscarDocentes as any).mockResolvedValue([
            {
                id_profesor: 'USR-2',
                id_usuario: 2,
                nombre_completo: 'VICERRECTOR ACADEMICO',
                rol_principal: 'Vicerrector',
                total_asignaturas: 0,
                total_documentos: 0,
                total_firmas: 12,
                carreras: [],
            },
        ]);

        (verificationService.obtenerRecorridoDocente as any).mockResolvedValue({
            docente: {
                id_profesor: 'USR-2',
                nombre_completo: 'VICERRECTOR ACADEMICO',
                rol_principal: 'Vicerrector',
                total_asignaturas: 0,
                total_documentos: 0,
                total_firmas: 12,
                carreras: [],
            },
            asignaturas: [],
            documentos: [],
            recorrido: [],
        });

        render(
            <MemoryRouter>
                <DocenteRecorridoPanel onVerifyCode={vi.fn()} />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getAllByText('VICERRECTOR ACADEMICO').length).toBeGreaterThan(0);
        });

        expect(screen.getByPlaceholderText('Buscar persona por nombre o correo...')).toBeInTheDocument();
        expect(screen.getByText('0 docs · 12 firmas')).toBeInTheDocument();
    });
});
