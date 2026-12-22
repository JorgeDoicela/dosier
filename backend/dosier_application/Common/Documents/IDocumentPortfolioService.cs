namespace Dosier.Application.Common.Documents;

/// <summary>
/// Servicio de portafolio multi-documento y herencia declarativa entre instancias
/// (ej. PEA_OFICIAL -> PLAN_ANALITICO / GUIA_APE / GUIA_ESTUDIO).
/// </summary>
public interface IDocumentPortfolioService
{
    Task<IReadOnlyList<TemplateCatalogItemDto>> GetTemplateCatalogAsync(
        string? scopeType = null,
        CancellationToken cancellationToken = default);

    Task<ExpedientePortfolioDto?> GetExpedientePortfolioAsync(
        int idExpediente,
        string? idSigafiCaller = null,
        bool isAdmin = false,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PortfolioDocumentSummaryDto>> GetScopeDocumentsAsync(
        string scopeType,
        string? idPeriodo = null,
        int? idCarrera = null,
        string? idDocente = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default);

    Task<CreatePortfolioInstanceResult> CreatePortfolioInstanceAsync(
        CreatePortfolioInstanceRequest request,
        int idUsuario,
        string? idSigafi,
        CancellationToken cancellationToken = default);

    Task<SyncFromParentResult> SyncFromParentAsync(
        string targetInstanceUuid,
        bool overwriteExisting = false,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PortfolioTrayItemDto>> GetPortfolioTrayAsync(
        string? templateCode = null,
        string? idPeriodo = null,
        int? idCarrera = null,
        string? workflowState = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PortfolioTemplateAnalyticsDto>> GetPortfolioAnalyticsAsync(
        string? idPeriodo = null,
        int? idCarrera = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<SupervisionExpedienteDto>> GetSupervisionExpedientesAsync(
        string? idPeriodo = null,
        int? idCarrera = null,
        string? templateCode = null,
        IReadOnlyCollection<int>? allowedCarreraIds = null,
        CancellationToken cancellationToken = default);
}
