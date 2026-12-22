// ═══════════════════════════════════════════════════════════════════
// DOSIER — Document Component Registry
//
// Mapeo de IDs de sección → Componentes React.
//
// ¿Por qué existe este archivo separado?
// ──────────────────────────────────────
// El DocumentTemplateRegistry define los ESQUEMAS de datos (qué campos
// existen, qué listas, qué schema inicial). Es puro JSON — puede usarse
// en tests, en el backend, o en cualquier contexto no-React.
//
// Este archivo es el que trae los componentes de React al sistema.
// Solo se importa en contextos donde React está disponible.
//
// Extensión:
// ─────────────────────────────────────────────────────────────────
// Para agregar un nuevo documento con secciones personalizadas:
//   1. Define el schema en DocumentTemplateRegistry.ts
//   2. Crea tu componente de sección (ej: ActaSection.tsx)
//   3. Registra el id de la sección aquí
//
// Si NO registras un id aquí, se usa AgnosticSection como fallback automático.
// ═══════════════════════════════════════════════════════════════════

import { BibliographySection }    from '../../../components/DOSIER/sections/BibliographySection';
import { AgnosticSection }        from '../../../components/DOSIER/sections/AgnosticSection';
import { MultiSectionTableSection } from '../../../components/DOSIER/sections/MultiSectionTableSection';
import {
    PeaGeneralSection,
    PeaObjectivesSection,
    PeaPrerequisitesSection,
    PeaCharacterizationSection,
    PeaCareerOutcomesSection,
    PeaSubjectOutcomesSection,
    PeaCompetenciesSection,
    PeaContentsSection,
    PeaMethodologySection,
    PeaResourcesSection,
    PeaEvaluationSection,
    PeaBibliographySection,
    PeaSignaturesSection
} from '../../../components/DOSIER/sections/pea';
import {
    PlanAnaliticoGeneralSection,
    PlanAnaliticoObjectiveSection,
    PlanAnaliticoOutcomesSection,
    PlanAnaliticoMatrixSection,
    PlanAnaliticoResourcesSection,
    PlanAnaliticoEvaluationSection,
    PlanAnaliticoSignaturesSection
} from '../../../components/DOSIER/sections/planAnalitico';

/**
 * Mapa de nombre string de componente → Componente React real
 */
export const COMPONENT_MAP: Record<string, React.ComponentType<any>> = {
    'BibliographySection': BibliographySection,
    'AgnosticSection': AgnosticSection,
    'MultiSectionTableSection': MultiSectionTableSection,

    // ── PROGRAMA DE ESTUDIO DE LA ASIGNATURA (PEA) ────────────────
    'PeaGeneralSection': PeaGeneralSection,
    'PeaObjectivesSection': PeaObjectivesSection,
    'PeaPrerequisitesSection': PeaPrerequisitesSection,
    'PeaCharacterizationSection': PeaCharacterizationSection,
    'PeaCareerOutcomesSection': PeaCareerOutcomesSection,
    'PeaSubjectOutcomesSection': PeaSubjectOutcomesSection,
    'PeaCompetenciesSection': PeaCompetenciesSection,
    'PeaContentsSection': PeaContentsSection,
    'PeaMethodologySection': PeaMethodologySection,
    'PeaResourcesSection': PeaResourcesSection,
    'PeaEvaluationSection': PeaEvaluationSection,
    'PeaBibliographySection': PeaBibliographySection,
    'PeaSignaturesSection': PeaSignaturesSection,

    // ── PLAN ANALÍTICO 2026 ───────────────────────────────────────
    'PlanAnaliticoGeneralSection': PlanAnaliticoGeneralSection,
    'PlanAnaliticoObjectiveSection': PlanAnaliticoObjectiveSection,
    'PlanAnaliticoOutcomesSection': PlanAnaliticoOutcomesSection,
    'PlanAnaliticoMatrixSection': PlanAnaliticoMatrixSection,
    'PlanAnaliticoResourcesSection': PlanAnaliticoResourcesSection,
    'PlanAnaliticoEvaluationSection': PlanAnaliticoEvaluationSection,
    'PlanAnaliticoSignaturesSection': PlanAnaliticoSignaturesSection
};

/**
 * Mapa de ID de sección → componente React específico.
 * Clave: ID de sección tal como se define en DocumentTemplateRegistry.ts
 * Valor: Componente React de sección
 */
export const DocumentComponentRegistry: Record<string, React.ComponentType<any>> = {
    // ── PROGRAMA DE ESTUDIO DE LA ASIGNATURA (PEA) ────────────────
    'pea_general_section':          PeaGeneralSection,
    'pea_objectives_section':       PeaObjectivesSection,
    'pea_prerequisites_section':    PeaPrerequisitesSection,
    'pea_characterization_section': PeaCharacterizationSection,
    'pea_career_outcomes_section':  PeaCareerOutcomesSection,
    'pea_subject_outcomes_section': PeaSubjectOutcomesSection,
    'pea_competencies_rda_section': PeaCompetenciesSection,
    'pea_contents_section':         PeaContentsSection,
    'pea_methodology_section':      PeaMethodologySection,
    'pea_resources_section':        PeaResourcesSection,
    'pea_evaluation_section':       PeaEvaluationSection,
    'pea_bibliography_section':     PeaBibliographySection,
    'pea_signatures_section':       PeaSignaturesSection,

    // ── PLAN ANALÍTICO 2026 (IDs unificados con Panel Editable) ──
    'plan_analitico_general_section':            PlanAnaliticoGeneralSection,
    'plan_analitico_objective_section':          PlanAnaliticoObjectiveSection,
    'plan_analitico_outcomes_section':           PlanAnaliticoOutcomesSection,
    'plan_analitico_methodology_matrix_section': PlanAnaliticoMatrixSection,
    'plan_analitico_resources_section':          PlanAnaliticoResourcesSection,
    'plan_analitico_evaluation_section':         PlanAnaliticoEvaluationSection,
    'plan_analitico_signatures_section':         PlanAnaliticoSignaturesSection,
};

/**
 * Resuelve el componente React correcto para una sección dada.
 * Si no existe un componente específico, devuelve AgnosticSection.
 *
 * @param sectionId - ID de la sección (ej: 'identificacion', 'tecnico')
 * @param overrideComponent - Componente definido directamente en la config de la sección (compat legacy)
 */
export function getDocumentSection(
    sectionId: string,
    overrideComponent?: React.ComponentType<any>
): React.ComponentType<any> {
    // Prioridad 1: Componente explícito en la config de la sección (retrocompatibilidad)
    if (overrideComponent) return overrideComponent;
    // Prioridad 2: Resolución por nombre de componente
    if (COMPONENT_MAP[sectionId]) return COMPONENT_MAP[sectionId];
    // Prioridad 3: Registro explícito por ID
    if (DocumentComponentRegistry[sectionId]) return DocumentComponentRegistry[sectionId];
    // Prioridad 4: Prefijos dinámicos de bloques conocidos
    if (sectionId && typeof sectionId === 'string' && sectionId.startsWith('multi_section_table')) {
        return MultiSectionTableSection;
    }
    // Fallback: AgnosticSection para secciones dinámicas del backend
    return AgnosticSection;
}

// Necesario para el tipado del import
import type React from 'react';
