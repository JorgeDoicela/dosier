using System.Text.Json.Serialization;

namespace Dosier.Application.Common.Documents;

public sealed class InheritanceConfigModel
{
    [JsonPropertyName("sourceTemplateCode")]
    public string SourceTemplateCode { get; set; } = string.Empty;

    [JsonPropertyName("fieldMappings")]
    public Dictionary<string, string> FieldMappings { get; set; } = new();
}

public sealed record TemplateCatalogItemDto(
    string Code,
    string Name,
    string? Description,
    string ScopeType,
    string Cardinality,
    int Version,
    bool RequiresSignature,
    bool HasInheritance,
    string? SourceTemplateCode,
    bool AllowsCollaboration = true
);

public sealed record PortfolioDocumentSummaryDto(
    string Uuid,
    string TemplateCode,
    string TemplateName,
    string ScopeType,
    string Cardinality,
    int SequenceNumber,
    string? Title,
    string WorkflowState,
    int State,
    int ContentVersion,
    int FirmasCompletadas,
    int FirmasRequeridas,
    bool HasParentUpdate,
    string? ParentTemplateCode,
    string? ParentInstanceUuid,
    DateTime UpdatedAt,
    DateTime? ApprovedAt,
    int ColaboradoresActivos = 0,
    int ColaboradoresPendientes = 0
);

public sealed record ExpedientePortfolioDto(
    int IdExpediente,
    string UuidExpediente,
    int? IdAsignacion,
    string? IdPeriodo,
    int IdCarrera,
    int IdAsignatura,
    string? NombreAsignatura,
    string? CodigoAsignatura,
    string? NombreCarrera,
    IReadOnlyList<TemplateCatalogItemDto> PlantillasDisponibles,
    IReadOnlyList<PortfolioDocumentSummaryDto> Documentos,
    bool EsPropietario = true
);

public sealed record CreatePortfolioInstanceRequest(
    string TemplateCode,
    int? IdExpediente = null,
    string? EntityUuid = null,
    string? IdPeriodo = null,
    int? IdCarrera = null,
    int? IdAsignatura = null,
    int? IdAsignacion = null,
    string? Title = null,
    bool InheritFromParent = true
);

public sealed record CreatePortfolioInstanceResult(
    bool Success,
    string? Error,
    PortfolioDocumentSummaryDto? Document = null,
    bool InheritedFromParent = false,
    string? ParentInstanceUuid = null
);

public sealed record SyncFromParentResult(
    bool Success,
    string? Error,
    int FieldsSynced = 0,
    int NewParentVersion = 0
);

public sealed record PortfolioTrayItemDto(
    string Uuid,
    string TemplateCode,
    string TemplateName,
    string ScopeType,
    int SequenceNumber,
    string? Title,
    string WorkflowState,
    string? IdPeriodo,
    int? IdCarrera,
    string? NombreCarrera,
    int? IdAsignatura,
    string? NombreAsignatura,
    string? IdDocentePropietario,
    string? NombreDocente,
    int FirmasCompletadas,
    int FirmasRequeridas,
    DateTime UpdatedAt,
    DateTime? ApprovedAt,
    int? IdExpediente = null,
    string? EntityUuid = null,
    string? CodigoAsignatura = null,
    string? Nivel = null,
    string? Modalidad = null,
    string? Paralelo = null
);

public sealed record SupervisionExpedienteDto(
    int IdExpediente,
    string UuidExpediente,
    string IdPeriodo,
    int IdCarrera,
    string? NombreCarrera,
    int IdAsignatura,
    string? NombreAsignatura,
    string? CodigoAsignatura,
    string? Nivel,
    string? Modalidad,
    string? Paralelo,
    string? IdDocenteResponsable,
    string? NombreDocente,
    int TotalPlantillasRequeridas,
    int TotalDocumentos,
    int PendientesRevision,
    int Observados,
    int Aprobados,
    int Borradores,
    DateTime UltimaActualizacion,
    IReadOnlyList<PortfolioTrayItemDto> Documentos
);

public sealed record PortfolioTemplateAnalyticsDto(
    string TemplateCode,
    string TemplateName,
    string ScopeType,
    int Total,
    int Borrador,
    int EnRevision,
    int Observado,
    int Aprobado
);
