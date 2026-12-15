using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents;

/// <summary>
/// Relación de herencia o anexo entre dos instancias documentales (ej. PEA_OFICIAL -> PLAN_ANALITICO / GUIA_APE).
/// </summary>
public class DocDocumentoRelacion : ISystemScopedEntity
{
    public int IdRelacion { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string SourceInstanceUuid { get; set; } = string.Empty;
    public string TargetInstanceUuid { get; set; } = string.Empty;
    public string RelationType { get; set; } = "DERIVED_FROM";
    public int SourceContentVersion { get; set; } = 1;
    public DateTime SyncedAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
