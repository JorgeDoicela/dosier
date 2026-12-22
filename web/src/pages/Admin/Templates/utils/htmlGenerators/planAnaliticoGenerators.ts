/**
 * @file planAnaliticoGenerators.ts
 * @description Generadores HTML con bindings Handlebars dinámicos para los 7 bloques
 * del Formato Plan Analítico 2026 del ISTPET.
 * Produce HTML compatible con iText 9 / HandlebarsTemplateEngine y CSS Paged Media
 * (páginas 1 y 5 en Portrait; Sección 4 Matriz de 19 Semanas en Landscape).
 */

import type { DocumentBlock } from '../../types';

export function generatePlanAnaliticoGeneralHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.sectionTitle || block.title || '1.  DATOS INFORMATIVOS';
    const headerText = c.headerText || 'Información General';
    const headerColor = c.headerColor || '#1F3864';
    const fields =
        c.fields && Array.isArray(c.fields) && c.fields.length >= 10
            ? c.fields
            : [
                  { label: 'Código de Carrera:' },
                  { label: 'Asignatura:' },
                  { label: 'Carrera' },
                  { label: 'Periodo Académico:' },
                  { label: 'Modalidad:' },
                  { label: 'Nivel:' },
                  { label: 'Créditos:' },
                  { label: 'Profesor Responsable de la Asignatura:' },
                  { label: 'Horario de tutoría académica:' },
                  { label: 'E-mail del docente' },
              ];

    const lbl = 'padding: 3px 6px; font-weight: bold; border: 1px solid #000000; background-color: #ffffff; color: #000000; vertical-align: middle;';
    const val = 'padding: 3px 6px; border: 1px solid #000000; background-color: #ffffff; color: #000000; vertical-align: middle;';

    return `
    <style>
        @page plan_landscape {
            size: A4 landscape;
            margin: 1.5cm 1.2cm 1.5cm 1.2cm;
        }
        .plan-analitico-landscape {
            page: plan_landscape;
            page-break-before: always;
            page-break-after: always;
        }
    </style>
    <div class="section-container" style="margin-bottom: 18px; font-family: 'Times New Roman', Times, serif;">
        <div style="text-align: center; margin-bottom: 14px; font-family: Calibri, 'Segoe UI', Arial, sans-serif;">
            <h2 style="font-size: 11pt; font-weight: bold; color: #002060; text-transform: uppercase; margin: 0; letter-spacing: 0.2px;">PLAN ANALÍTICO DE LA ASIGNATURA: {{default NombreAsignatura "NOMBRE DE LA ASIGNATURA"}}</h2>
        </div>
        <div style="margin-bottom: 10px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
        <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt;">
            <thead>
                <tr style="background-color: ${headerColor}; color: #ffffff;">
                    <th colspan="4" style="padding: 4px 6px; text-align: left; font-weight: bold; font-size: 10.5pt; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff;">${headerText}</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td style="width: 22%; ${lbl}">${fields[0]?.label || 'Código de Carrera:'}</td>
                    <td style="width: 25%; ${val}">{{default CodigoCarrera ""}}</td>
                    <td style="width: 23%; ${lbl}">${fields[1]?.label || 'Asignatura:'}</td>
                    <td style="width: 30%; ${val}">{{default NombreAsignatura ""}}</td>
                </tr>
                <tr>
                    <td style="${lbl}">${fields[2]?.label || 'Carrera'}</td>
                    <td style="${val}">{{default Carrera ""}}</td>
                    <td style="${lbl}">${fields[3]?.label || 'Periodo Académico:'}</td>
                    <td style="${val}">{{default PeriodoAcademico ""}}</td>
                </tr>
                <tr>
                    <td style="${lbl}">${fields[4]?.label || 'Modalidad:'}</td>
                    <td style="${val}">{{default Modalidad ""}}</td>
                    <td style="${lbl}">${fields[5]?.label || 'Nivel:'}</td>
                    <td style="${val}">{{default Nivel ""}}</td>
                </tr>
                <tr>
                    <td style="${lbl}">${fields[6]?.label || 'Créditos:'}</td>
                    <td style="${val}">{{default Creditos ""}}</td>
                    <td style="${lbl}">${fields[7]?.label || 'Profesor Responsable de la Asignatura:'}</td>
                    <td style="${val}">{{default ProfesorResponsable ""}}</td>
                </tr>
                <tr>
                    <td style="${lbl}">${fields[8]?.label || 'Horario de tutoría académica:'}</td>
                    <td style="${val}">{{default HorarioTutoria ""}}</td>
                    <td style="${lbl}">${fields[9]?.label || 'E-mail del docente'}</td>
                    <td style="${val}">{{default EmailDocente ""}}</td>
                </tr>
            </tbody>
        </table>
    </div>`;
}

export function generatePlanAnaliticoObjectiveHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.title || block.title || '2.  OBJETIVO GENERAL';

    return `
    <div class="section-container" style="margin-bottom: 18px; font-family: 'Times New Roman', Times, serif;">
        <div style="margin-bottom: 8px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
        <div class="rich-content" style="font-family: 'Times New Roman', Times, serif; font-size: 10.5pt; line-height: 1.45; text-align: justify; color: #000000; min-height: 18px;">
            {{{ObjetivoGeneral}}}
        </div>
    </div>`;
}

export function generatePlanAnaliticoOutcomesHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.title || block.title || '3.  RESULTADOS DE APRENDIZAJE DE LA ASIGNATURA';
    const headerColor = c.headerColor || '#1F3864';

    return `
    <div class="section-container" style="margin-bottom: 20px; font-family: 'Times New Roman', Times, serif;">
        <div style="margin-bottom: 10px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
        <table style="width: 96%; margin: 0 auto; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt;">
            <thead>
                <tr style="background-color: ${headerColor}; color: #ffffff;">
                    <th rowspan="2" style="width: 6.5%; padding: 4px 6px; text-align: left; font-weight: bold; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: top;">ID</th>
                    <th rowspan="2" style="width: 63.5%; padding: 4px 8px; text-align: left; font-weight: bold; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle;">Al finalizar el curso, el/a estudiante estará en capacidad de</th>
                    <th style="width: 30%; padding: 4px 6px; text-align: center; font-weight: bold; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle;">Nivel de desarrollo de los resultados de aprendizaje</th>
                </tr>
                <tr style="background-color: ${headerColor}; color: #ffffff;">
                    <th style="padding: 3px 6px; text-align: center; font-weight: bold; font-size: 10pt; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle;">Inicial / Medio / Alto</th>
                </tr>
            </thead>
            <tbody>
                {{#if ResultadosAprendizaje}}
                {{#each ResultadosAprendizaje}}
                <tr>
                    <td style="padding: 4px 6px; text-align: center; font-weight: bold; border: 1px solid #000000; vertical-align: middle; color: #000000;">{{this.id}}</td>
                    <td style="padding: 4px 8px; border: 1px solid #000000; vertical-align: middle; line-height: 1.35; color: #000000;">{{this.description}}</td>
                    <td style="padding: 4px 6px; text-align: center; vertical-align: middle; color: #000000;">{{this.level}}</td>
                </tr>
                {{/each}}
                {{else}}
                <tr><td style="height: 20px; border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="height: 20px; border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="height: 20px; border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                {{/if}}
            </tbody>
        </table>
    </div>`;
}

export function generatePlanAnaliticoMatrixHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.title || block.title || '4.  METODOLOGÍA, CONTENIDOS, RESULTADOS DE APRENDIZAJE';
    const headerColor = c.headerColor || '#1F3864';
    const weeksLabel = c.weeksLabel || '19 SEMANAS';

    return `
    <!-- DOSIER_LANDSCAPE_START -->
    <div class="section-container plan-analitico-landscape" style="margin-bottom: 12px; font-family: 'Times New Roman', Times, serif; page-break-inside: auto;">
        <div style="margin-bottom: 8px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
                        <table style="width: 100%; table-layout: fixed; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 9pt;">
            <colgroup>
                <col style="width: 26%;" />
                <col style="width: 4%;" />
                <col style="width: 18%;" />
                <col style="width: 15%;" />
                <col style="width: 16%;" />
                <col style="width: 8.5%;" />
                <col style="width: 6.25%;" />
                <col style="width: 6.25%;" />
            </colgroup>
            <thead style="display: table-header-group;">
                <tr style="background-color: ${headerColor}; color: #ffffff; text-align: center;">
                    <th rowspan="4" style="padding: 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle; font-weight: bold; font-size: 9.5pt;">CONTENIDOS<br/>(UNIDADES Y TEMAS)</th>
                    <th rowspan="4" style="padding: 0; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle; text-align: center; font-weight: bold; font-size: 8.5pt;"><div style="display: inline-block; width: 110px; margin: 0 -42px; transform: rotate(-90deg); transform-origin: center center; text-align: center; white-space: nowrap;">${weeksLabel}</div></th>
                    <th colspan="4" style="padding: 5px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle; font-weight: bold; font-size: 9.5pt;">ORGANIZACIÓN DEL APRENDIZAJE</th>
                    <th rowspan="4" style="padding: 0; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle; text-align: center; font-weight: bold; font-size: 7.5pt; line-height: 1.15;"><div style="display: inline-block; width: 130px; margin: 0 -44px; transform: rotate(-90deg); transform-origin: center center; text-align: center; white-space: nowrap;">ID RESULTADOS DE<br/>APRENDIZAJE DE LA<br/>ASIGNATURA</div></th>
                    <th rowspan="4" style="padding: 0; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle; text-align: center; font-weight: bold; font-size: 7.5pt; line-height: 1.15;"><div style="display: inline-block; width: 130px; margin: 0 -44px; transform: rotate(-90deg); transform-origin: center center; text-align: center; white-space: nowrap;">CALIFICACIÓN DE<br/>ACTIVIDADES<br/>EVALUATIVAS</div></th>
                </tr>
                <tr style="background-color: ${headerColor}; color: #ffffff; text-align: center; font-size: 8.5pt;">
                    <th style="padding: 5px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle;">DOCENCIA<br/><br/><span style="font-size: 8pt; font-weight: bold;">Descripción de la Metodología a aplicar</span></th>
                    <th style="padding: 5px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle;">PRÁCTICO EXPERIMENTAL<br/><br/><span style="font-size: 8pt; font-weight: bold;">Descripción de la práctica</span></th>
                    <th style="padding: 5px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: middle;">ACTIVIDADES AUTÓNOMAS<br/><br/><span style="font-size: 8pt; font-weight: bold;">Tareas o actividades a evaluar</span></th>
                    <th style="padding: 4px 2px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; vertical-align: top; font-weight: bold; font-size: 8.5pt;">TOTAL<br/>100%</th>
                </tr>
                <tr style="background-color: #D9D9D9; color: #000000; text-align: center; font-size: 8.5pt; font-weight: bold;">
                    <td style="height: 36px; padding: 3px; border: 1px solid #000000; background-color: #D9D9D9; vertical-align: middle;">{{default HorasDocencia ""}}</td>
                    <td style="padding: 3px; border: 1px solid #000000; background-color: #D9D9D9; vertical-align: middle;">{{default HorasPractico ""}}</td>
                    <td style="padding: 3px; border: 1px solid #000000; background-color: #D9D9D9; vertical-align: middle;">{{default HorasAutonomo ""}}</td>
                    <td style="padding: 3px 2px; border: 1px solid #000000; background-color: #D9D9D9; vertical-align: top; font-weight: bold;">HORAS</td>
                </tr>
                <tr style="background-color: #ffffff; color: #000000; text-align: center; font-size: 8pt;">
                    <td style="height: 30px; padding: 3px; border: 1px solid #000000; background-color: #ffffff; vertical-align: middle;">{{default HorasDocenciaSemana ""}}</td>
                    <td style="padding: 3px; border: 1px solid #000000; background-color: #ffffff; vertical-align: middle;">{{default HorasPracticoSemana ""}}</td>
                    <td style="padding: 3px; border: 1px solid #000000; background-color: #ffffff; vertical-align: middle;">{{default HorasAutonomoSemana ""}}</td>
                    <td style="padding: 3px 2px; border: 1px solid #000000; background-color: #ffffff; vertical-align: middle; font-weight: bold;">HORAS<br/>SEMANA</td>
                </tr>
            </thead>
            <tbody>
                {{#if UnidadesPlan}}
                {{#each UnidadesPlan}}
                <tr style="background-color: #ffffff; font-weight: bold; font-size: 9pt; page-break-inside: avoid;">
                    <td colspan="2" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">{{this.unitTitle}}</td>
                    <td colspan="4" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">ACTIVIDADES Y ESTRATEGIAS DE APRENDIZAJE</td>
                    <td style="padding: 4px; border: 1px solid #000000;">&nbsp;</td>
                    <td style="padding: 4px; border: 1px solid #000000;">&nbsp;</td>
                </tr>
                {{#each this.rows}}
                <tr style="font-size: 8.5pt; page-break-inside: avoid;">
                    <td style="padding: 3px 6px; border: 1px solid #000000; vertical-align: middle;">{{this.tema}}</td>
                    <td style="padding: 3px 2px; border: 1px solid #000000; text-align: center; vertical-align: middle;">{{this.semana}}</td>
                    <td style="padding: 3px 6px; border: 1px solid #000000; vertical-align: middle; line-height: 1.3;">{{this.docencia}}</td>
                    <td style="padding: 3px 6px; border: 1px solid #000000; vertical-align: middle; line-height: 1.3;">{{this.practico}}</td>
                    <td colspan="2" style="padding: 3px 6px; border: 1px solid #000000; vertical-align: middle; line-height: 1.3;">{{this.autonomo}}</td>
                    <td style="padding: 3px 4px; border: 1px solid #000000; text-align: center; vertical-align: middle;">{{this.rdaId}}</td>
                    <td style="padding: 3px 4px; border: 1px solid #000000; text-align: center; vertical-align: middle;">{{this.calificacion}}</td>
                </tr>
                {{/each}}
                {{/each}}
                {{else}}
                <tr style="font-weight: bold; font-size: 9pt;"><td colspan="2" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">UNIDAD 1.</td><td colspan="4" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">ACTIVIDADES Y ESTRATEGIAS DE APRENDIZAJE</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 1:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 2:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 3:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 4:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 5:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 6:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 7:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 8:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr style="font-weight: bold;"><td style="padding: 3px 6px; border: 1px solid #000000;">Evaluación Primer Parcial</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="padding: 3px 6px; border: 1px solid #000000;">E.1</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="padding: 3px 4px; border: 1px solid #000000; text-align: center;">E.1:</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 9:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr style="font-weight: bold; font-size: 9pt;"><td colspan="2" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">UNIDAD 2.</td><td colspan="4" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">ACTIVIDADES Y ESTRATEGIAS DE APRENDIZAJE</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 10:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 11:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 12:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 13:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr style="font-weight: bold; font-size: 9pt;"><td colspan="2" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">UNIDAD 3.</td><td colspan="4" style="padding: 4px 8px; border: 1px solid #000000; text-align: center;">ACTIVIDADES Y ESTRATEGIAS DE APRENDIZAJE</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 14:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 15:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 16:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr><td style="padding: 3px 6px; border: 1px solid #000000;">Tema 17:</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td></tr>
                <tr style="font-weight: bold;"><td style="padding: 3px 6px; border: 1px solid #000000;">Evaluación Segundo Parcial</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="padding: 3px 6px; border: 1px solid #000000;">E2.</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="padding: 3px 4px; border: 1px solid #000000; text-align: center;">E.2:</td></tr>
                <tr style="font-weight: bold;"><td style="padding: 3px 6px; border: 1px solid #000000;">Evaluación Final</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="border: 1px solid #000000;">&nbsp;</td><td colspan="2" style="padding: 3px 6px; border: 1px solid #000000;">E3.</td><td style="border: 1px solid #000000;">&nbsp;</td><td style="padding: 3px 4px; border: 1px solid #000000; text-align: center;">E.3:</td></tr>
                {{/if}}
            </tbody>
        </table>
    </div>
    <!-- DOSIER_LANDSCAPE_END -->`;
}
export function generatePlanAnaliticoResourcesHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.title || block.title || '5.  RECURSOS DIDÁCTICOS / INFORMATIZACIÓN DEL APRENDIZAJE';

    return `
    <div class="section-container" style="margin-bottom: 18px; font-family: 'Times New Roman', Times, serif;">
        <div style="margin-bottom: 16px;">
            <div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: normal; margin-bottom: 6px; color: #000000;">Adaptación Curricular</div>
            <table style="width: 58%; margin: 0 auto; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt;">
                <tr>
                    <td style="width: 38%; padding: 2px 6px; border: 1px solid #000000; color: #000000;">Aplica</td>
                    <td style="width: 12%; padding: 2px 4px; text-align: center; border: 1px solid #000000; font-weight: bold; color: #000000;">{{default AdaptacionAplicaX ""}}</td>
                    <td style="width: 38%; padding: 2px 6px; border: 1px solid #000000; color: #000000;">No aplica</td>
                    <td style="width: 12%; padding: 2px 4px; text-align: center; border: 1px solid #000000; font-weight: bold; color: #000000;">{{default AdaptacionNoAplicaX ""}}</td>
                </tr>
            </table>
            {{#if AdaptacionDetalle}}
            <div style="margin-top: 6px; font-family: 'Times New Roman', Times, serif; font-size: 10pt; color: #000000;">{{AdaptacionDetalle}}</div>
            {{/if}}
        </div>
        <div style="margin-bottom: 8px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
        <div class="rich-content" style="font-family: 'Times New Roman', Times, serif; font-size: 10.5pt; line-height: 1.45; text-align: justify; color: #000000; min-height: 18px;">
            {{{RecursosDidacticos}}}
        </div>
    </div>`;
}

export function generatePlanAnaliticoEvaluationHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.title || block.title || '6.  EVALUACIÓN';
    const headerColor = c.headerColor || '#1F3864';

    return `
    <div class="section-container" style="margin-bottom: 20px; font-family: 'Times New Roman', Times, serif;">
        <div style="margin-bottom: 10px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
        <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt;">
            <thead>
                <tr style="background-color: ${headerColor}; color: #ffffff; text-align: center;">
                    <th style="width: 30%; padding: 4px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">NOTAS</th>
                    <th style="width: 49%; padding: 4px 8px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">TIPO DE EVALUACIÓN</th>
                    <th style="width: 21%; padding: 4px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">CALIFICACIÓN</th>
                </tr>
            </thead>
            <tbody>
                {{#if MatrizEvaluacion}}
                {{#each MatrizEvaluacion}}
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; vertical-align: top; color: #000000;">{{this.notaLabel}}</td>
                    <td style="padding: 4px 8px; border: 1px solid #000000; vertical-align: top; line-height: 1.3; color: #000000;">{{this.tipoEvaluacion}}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; vertical-align: top; color: #000000;">{{this.calificacion}}</td>
                </tr>
                {{/each}}
                {{else}}
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; vertical-align: top; color: #000000;">NOTA PARCIAL 1</td>
                    <td style="padding: 4px 8px; border: 1px solid #000000; vertical-align: top; line-height: 1.3; color: #000000;">ACTIVIDADES AUTÓNOMAS Y PRÁCTICO EXPERIMENTALES (FRECUENTES)</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; vertical-align: top; color: #000000;">10.00</td>
                </tr>
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; vertical-align: top; color: #000000;">NOTA PARCIAL 2</td>
                    <td style="padding: 4px 8px; border: 1px solid #000000; vertical-align: top; line-height: 1.3; color: #000000;">EVALUACIONES SUMATIVAS DE LAS UNIDADES DE ESTUDIO (PARCIAL)</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; vertical-align: top; color: #000000;">10.00</td>
                </tr>
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; vertical-align: top; color: #000000;">NOTA EXAMEN FINAL</td>
                    <td style="padding: 4px 8px; border: 1px solid #000000; vertical-align: top; line-height: 1.3; color: #000000;">EVALUACIÓN FINAL DE LA ASIGNATURA (EXAMEN)</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; vertical-align: top; color: #000000;">10.00</td>
                </tr>
                {{/if}}
            </tbody>
        </table>
    </div>`;
}

export function generatePlanAnaliticoSignaturesHtml(block: DocumentBlock): string {
    const c = block.config || {};
    const secTitle = c.title || block.title || '7.  FIRMAS DE RESPONSABILIDAD';
    const headerColor = c.headerColor || '#1F3864';
    const signatureBoxHeight = c.signatureBoxHeight || 85;
    const signatories =
        c.signatories && Array.isArray(c.signatories) && c.signatories.length === 3
            ? c.signatories
            : [
                  { header: 'ELABORADO', cargo: 'Docente' },
                  { header: 'REVISADO', cargo: 'Coordinador de Carrera' },
                  { header: 'APROBADO', cargo: 'Coordinador Académico' },
              ];

    return `
    <div class="section-container" style="margin-bottom: 18px; font-family: 'Times New Roman', Times, serif; page-break-inside: avoid;">
        <div style="margin-bottom: 10px; padding-left: 24px;">
            <h3 style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; font-weight: bold; font-style: italic; color: #4472C4; margin: 0;">${secTitle}</h3>
        </div>
        <table style="width: 100%; border-collapse: collapse; border: 1px solid #000000; font-family: 'Times New Roman', Times, serif; font-size: 10.5pt;">
            <thead>
                <tr style="background-color: ${headerColor}; color: #ffffff; text-align: center;">
                    <th style="width: 20%; padding: 4px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">DESCRIPCIÓN</th>
                    <th style="width: 26%; padding: 4px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">${signatories[0].header}</th>
                    <th style="width: 28%; padding: 4px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">${signatories[1].header}</th>
                    <th style="width: 26%; padding: 4px 6px; border: 1px solid #000000; background-color: ${headerColor}; color: #ffffff; font-weight: bold;">${signatories[2].header}</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; background-color: #ffffff; color: #000000; vertical-align: middle;">FIRMA</td>
                    <td style="height: ${signatureBoxHeight}px; border: 1px solid #000000; vertical-align: middle; text-align: center;">{{{FirmaElaboradoImg}}}</td>
                    <td style="height: ${signatureBoxHeight}px; border: 1px solid #000000; vertical-align: middle; text-align: center;">{{{FirmaRevisadoImg}}}</td>
                    <td style="height: ${signatureBoxHeight}px; border: 1px solid #000000; vertical-align: middle; text-align: center;">{{{FirmaAprobadoImg}}}</td>
                </tr>
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; background-color: #ffffff; color: #000000; vertical-align: middle;">NOMBRE</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: middle;">{{default FirmaElaboradoDocente ProfesorResponsable}}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: middle;">{{default FirmaRevisadoCoord ""}}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: middle;">{{default FirmaAprobadoAcad ""}}</td>
                </tr>
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; background-color: #ffffff; color: #000000; vertical-align: middle;">CARGO</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: top;">${signatories[0].cargo}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: top;">${signatories[1].cargo}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: top;">${signatories[2].cargo}</td>
                </tr>
                <tr>
                    <td style="padding: 4px 6px; border: 1px solid #000000; background-color: #ffffff; color: #000000; vertical-align: middle;">FECHA</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: middle;">{{default FirmaElaboradoFecha ""}}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: middle;">{{default FirmaRevisadoFecha ""}}</td>
                    <td style="padding: 4px 6px; border: 1px solid #000000; text-align: center; color: #000000; vertical-align: middle;">{{default FirmaAprobadoFecha ""}}</td>
                </tr>
            </tbody>
        </table>
    </div>`;
}