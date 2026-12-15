using Microsoft.EntityFrameworkCore;
using dosier_infrastructure.data.models.Configurations;

namespace dosier_infrastructure.data.models;

public partial class DosierContext
{
    partial void OnModelCreatingDosier(ModelBuilder modelBuilder)
    {
        // Motor de Documentos
        modelBuilder.ApplyConfiguration(new DocumentInstanceConfiguration());
        modelBuilder.ApplyConfiguration(new DocumentTemplateConfiguration());
        modelBuilder.ApplyConfiguration(new DocDocumentTemplateVersionConfiguration());
        modelBuilder.ApplyConfiguration(new DocDocumentoObservacionConfiguration());
        modelBuilder.ApplyConfiguration(new DocDocumentoTrazabilidadConfiguration());
        modelBuilder.ApplyConfiguration(new DocDocumentoRelacionConfiguration());
        modelBuilder.ApplyConfiguration(new DocDocumentoColaboradorConfiguration());
        modelBuilder.ApplyConfiguration(new DocumentAuditEntryConfiguration());
        modelBuilder.ApplyConfiguration(new DocDocumentoSeccionMetadataConfiguration());

        // Trabajo Colaborativo (Cowork)
        modelBuilder.ApplyConfiguration(new DocCoworkDocumentoConfiguration());
        modelBuilder.ApplyConfiguration(new DocCoworkUpdateConfiguration());
        modelBuilder.ApplyConfiguration(new DocCoworkSesionConfiguration());
        modelBuilder.ApplyConfiguration(new DocCollaborationCommentConfiguration());

        // Calendario
        modelBuilder.ApplyConfiguration(new DocCalendarioEventoNormativoConfiguration());
        modelBuilder.ApplyConfiguration(new DocCalendarioAlertaEnviadaConfiguration());

        // Feedback
        modelBuilder.ApplyConfiguration(new DocFeedbackReporteConfiguration());

        // Gobernanza Curricular y Antecedentes Institucionales
        modelBuilder.ApplyConfiguration(new DocNormativaConfiguration());
        modelBuilder.ApplyConfiguration(new DocNormativaArticuloConfiguration());
        modelBuilder.ApplyConfiguration(new DocModeloEducativoConfiguration());
        modelBuilder.ApplyConfiguration(new DocPerfilEgresoConfiguration());
        modelBuilder.ApplyConfiguration(new DocPerfilEgresoResultadoConfiguration());
        modelBuilder.ApplyConfiguration(new DocExpedienteCurricularConfiguration());
        modelBuilder.ApplyConfiguration(new DocAutoridadCurricularConfiguration());

        // Módulos Curriculares Oficiales (Los 4 Documentos ISTPET)
        // 1. PEA (contenido estructurado consolidado en doc_pea.contenidoEstructuradoJson)
        modelBuilder.ApplyConfiguration(new DocPeaConfiguration());
        modelBuilder.ApplyConfiguration(new DocPeaObservacionConfiguration());
        modelBuilder.ApplyConfiguration(new DocPeaTrazabilidadConfiguration());
    }
}
