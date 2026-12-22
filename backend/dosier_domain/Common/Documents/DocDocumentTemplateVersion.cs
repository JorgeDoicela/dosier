using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents;

/// <summary>
/// Snapshot inmutable de una versión publicada de DocumentTemplate.
/// Garantiza fidelidad forense al re-renderizar o auditar instancias históricas.
/// </summary>
public class DocDocumentTemplateVersion : ISystemScopedEntity
{
    public int Id { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public int TemplateId { get; set; }
    public string TemplateCode { get; set; } = string.Empty;
    public int Version { get; set; }
    public string HtmlContent { get; set; } = string.Empty;
    public string? CustomCss { get; set; }
    public string? CollaborativeFieldsJson { get; set; }
    public string? ThemeConfigJson { get; set; }
    public string? WorkflowConfigJson { get; set; }
    public string? SignaturePolicyJson { get; set; }
    public string? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public virtual DocumentTemplate? Template { get; set; }
}
