import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GenericDocumentReviewSections } from '../GenericDocumentReviewSections';
import type { ProjectDetail } from '../../types/revisionTecnicaTypes';

vi.mock('../SectionObservationColumn', () => ({
    SectionObservationColumn: ({ sectionKey, sectionLabel, comments }: any) => (
        <div data-testid={`obs-col-${sectionKey}`}>
            {sectionLabel} ({comments.length})
        </div>
    ),
}));

describe('GenericDocumentReviewSections', () => {
    const baseProject: ProjectDetail = {
        uuid: 'inst-1',
        title: 'Plan Analítico - Algoritmos',
        status: 'EnRevision',
        presupuesto: 0,
        convocatoriaMontoMaximo: null,
        convocatoria: '2026-1',
        linea: 'Desarrollo de Software',
        carrera: 'Desarrollo de Software',
        dominio: 'Plan Analítico',
        descripcion: 'Objetivo',
        directorProyecto: 'Ing. Ana Ruiz',
        docente_elaborador: 'Ing. Ana Ruiz',
        periodo: '2026-1',
        semestre_nivel: 'Segundo Nivel',
    };

    const baseProps = {
        templateCode: 'PLAN_ANALITICO',
        templateName: 'Plan Analítico',
        templateSections: [] as any[],
        project: baseProject,
        docSnapshot: {} as Record<string, any>,
        validationResult: null,
        comments: {},
        canAudit: true,
        readOnly: false,
        submitting: false,
        isListening: false,
        onSaveComment: vi.fn().mockResolvedValue(undefined),
        onRemoveComment: vi.fn().mockResolvedValue(undefined),
        onStartListening: vi.fn(),
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renderiza ficha técnica, validaciones pendientes y todos los tipos de valores en renderValueContent', () => {
        const symbolVal = Symbol('custom');
        const templateSections = [
            {
                id: 'sec_tipos',
                label: 'Sección de Tipos',
                config: {
                    fields: [
                        { name: 'CampoNulo', label: 'Campo Nulo' },
                        { name: 'CampoBoolSi', label: 'Bool Sí' },
                        { name: 'CampoBoolNo', label: 'Bool No' },
                        { name: 'CampoNumero', label: 'Número' },
                        { name: 'CampoEspacios', label: 'Espacios' },
                        { name: 'CampoJsonArray', label: 'JSON Array' },
                        { name: 'CampoJsonObj', label: 'JSON Objeto' },
                        { name: 'CampoJsonInvalido', label: 'JSON Inválido' },
                        { name: 'CampoTexto', label: 'Texto Plano' },
                        { name: 'CampoArrayVacio', label: 'Array Vacío' },
                        { name: 'CampoTablaSinCols', label: 'Tabla Sin Cols' },
                        { name: 'CampoTabla', label: 'Tabla' },
                        { name: 'CampoListaPrimitivos', label: 'Lista Primitivos' },
                        { name: 'CampoObjVacio', label: 'Objeto Vacío' },
                        { name: 'CampoObjConDatos', label: 'Objeto Datos' },
                        { name: 'CampoFallback', label: 'Fallback' },
                        { name: 'campo_snake_match' },
                        { name: 'CampoCaseMatch', label: 'Case Match' },
                    ],
                },
            },
            {
                id: 'sec_vacia',
                label: 'Sección Sin Campos',
                config: { fields: [] },
            },
        ];

        const docSnapshot: Record<string, any> = {
            CampoNulo: null,
            CampoBoolSi: true,
            CampoBoolNo: false,
            CampoNumero: 48,
            CampoEspacios: '   ',
            CampoJsonArray: '[{"tema":"Unidad 1","horas":12}]',
            CampoJsonObj: '{"clave":"Valor JSON"}',
            CampoJsonInvalido: '{no es json valido}',
            CampoTexto: 'Descripción metodológica detallada',
            CampoArrayVacio: [],
            CampoTablaSinCols: [{ id: 1, _internal: 'x' }],
            CampoTabla: [
                { id: 1, _hidden: 'no', nombreCol: 'Fila 1', vacio: '', anidado: { x: 1 } },
            ],
            CampoListaPrimitivos: ['Elemento A', 'Elemento B'],
            CampoObjVacio: { _privado: true },
            CampoObjConDatos: {
                _skip: true,
                nombreAutor: 'Autor 1',
                sinValor: '',
                detalleExtra: { a: 2 },
            },
            CampoFallback: symbolVal,
            campo_snake_match: 'Valor por snake_case',
            campocasematch: 'Valor case-insensitive',
            campoExtraNoMapeado: 'Información adicional visible',
            _oculto: 'no mostrar',
            archivo_base64: 'AAAA',
            extraVacio: '',
            extraArrayVacio: [],
        };

        render(
            <GenericDocumentReviewSections
                {...baseProps}
                templateSections={templateSections}
                docSnapshot={docSnapshot}
                validationResult={{
                    is_valid: false,
                    errors: ['Falta completar la bibliografía básica', 'Horas no cuadran'],
                    warnings: [],
                }}
                comments={{
                    sec_tipos: [
                        { id: 1, status: 'Pendiente', text: 'Revisar', creadoEn: '', nombreUsuario: 'Coord' },
                    ],
                    sec_vacia: [
                        { id: 2, status: 'Pendiente', text: 'Obs 1', creadoEn: '', nombreUsuario: 'Coord' },
                        { id: 3, status: 'Pendiente', text: 'Obs 2', creadoEn: '', nombreUsuario: 'Coord' },
                    ],
                }}
            />
        );

        expect(screen.getByText('Plan Analítico - Algoritmos')).toBeInTheDocument();
        expect(screen.getByText('Desarrollo de Software')).toBeInTheDocument();
        expect(screen.getByText('Ing. Ana Ruiz')).toBeInTheDocument();
        expect(screen.getByText('2026-1')).toBeInTheDocument();
        expect(screen.getByText('Segundo Nivel')).toBeInTheDocument();
        expect(screen.getByText('Validaciones normativas pendientes (2)')).toBeInTheDocument();
        expect(screen.getByText('Falta completar la bibliografía básica')).toBeInTheDocument();

        expect(screen.getByText('Sí')).toBeInTheDocument();
        expect(screen.getByText('No')).toBeInTheDocument();
        expect(screen.getByText('48')).toBeInTheDocument();
        expect(screen.getByText('Unidad 1')).toBeInTheDocument();
        expect(screen.getByText('Valor JSON')).toBeInTheDocument();
        expect(screen.getByText('{no es json valido}')).toBeInTheDocument();
        expect(screen.getByText('Descripción metodológica detallada')).toBeInTheDocument();
        expect(screen.getByText('Fila 1')).toBeInTheDocument();
        expect(screen.getByText('{"x":1}')).toBeInTheDocument();
        expect(screen.getByText('Elemento A')).toBeInTheDocument();
        expect(screen.getByText('Sin datos')).toBeInTheDocument();
        expect(screen.getByText('Autor 1')).toBeInTheDocument();
        expect(screen.getByText('{"a":2}')).toBeInTheDocument();
        expect(screen.getByText('Symbol(custom)')).toBeInTheDocument();
        expect(screen.getByText('Valor por snake_case')).toBeInTheDocument();
        expect(screen.getByText('Valor case-insensitive')).toBeInTheDocument();

        expect(screen.getByText('Información adicional registrada')).toBeInTheDocument();
        expect(screen.getByText('Información adicional visible')).toBeInTheDocument();
        expect(screen.getByText(/Sin campos registrados en esta sección/)).toBeInTheDocument();
        expect(screen.getByText('1 observación')).toBeInTheDocument();
        expect(screen.getByText('2 observaciones')).toBeInTheDocument();
    });

    it('usa CUSTOM_SECTION_FIELD_MAP cuando las secciones no tienen config.fields y agrupa datos cuando ninguna sección tiene campos', () => {
        const { rerender } = render(
            <GenericDocumentReviewSections
                {...baseProps}
                templateSections={[
                    { id: 'plan_analitico_objective_section', label: 'Objetivo' },
                ]}
                docSnapshot={{
                    objetivo_general: 'Desarrollar algoritmos eficientes',
                }}
            />
        );

        expect(screen.getByText('Objetivo general de la asignatura')).toBeInTheDocument();
        expect(screen.getByText('Desarrollar algoritmos eficientes')).toBeInTheDocument();

        rerender(
            <GenericDocumentReviewSections
                {...baseProps}
                templateSections={[
                    { id: 'custom_sin_mapa', label: 'Personalizada' },
                ]}
                docSnapshot={{
                    campoReal: 'Dato real del snapshot',
                }}
            />
        );

        expect(screen.getByText('Datos y secciones registradas')).toBeInTheDocument();
        expect(screen.getByText('Dato real del snapshot')).toBeInTheDocument();
    });

    it('cae en fallback dinámico desde snapshot cuando no hay templateSections ni esquema en DocumentTemplateRegistry', () => {
        render(
            <GenericDocumentReviewSections
                {...baseProps}
                templateCode="PLANTILLA_DESCONOCIDA"
                templateName="Plantilla Custom"
                templateSections={[]}
                docSnapshot={{
                    tituloInforme: 'Informe de Cierre',
                    _interno: 'ignorar',
                    firma_base64: 'ignorar',
                }}
            />
        );

        expect(screen.getByText('Contenido del documento')).toBeInTheDocument();
        expect(screen.getByText('Titulo Informe')).toBeInTheDocument();
        expect(screen.getByText('Informe de Cierre')).toBeInTheDocument();
    });
});
