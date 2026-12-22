namespace Dosier.Application.Common.Documents;

/// <summary>
/// Motor declarativo de ciclo de vida documental multi-plantilla.
/// Gestiona capacidades, transiciones de estado, validaciones Strategy, observaciones,
/// trazabilidad forense, colaboradores y avance por firmas.
/// </summary>
public interface IDocumentWorkflowService
{
    Task<DocumentCapabilitiesDto?> GetCapabilitiesAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<TransitionWorkflowResult> TransitionStateAsync(
        string instanceUuid,
        TransitionWorkflowRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DocumentObservacionDto>> GetObservacionesAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default);

    Task<DocumentObservacionDto?> AddObservacionAsync(
        string instanceUuid,
        CreateObservacionRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<bool> SubsanarObservacionAsync(
        string instanceUuid,
        string observacionUuid,
        SubsanarObservacionRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteObservacionAsync(
        string instanceUuid,
        int idObservacion,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DocumentTrazabilidadDto>> GetTrazabilidadAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DocumentColaboradorDto>> GetColaboradoresAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default);

    Task<DocumentColaboradorDto?> InviteColaboradorAsync(
        string instanceUuid,
        InviteColaboradorRequest request,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<bool> RespondColaboracionAsync(
        string instanceUuid,
        RespondColaboracionRequest request,
        string? idSigafi,
        CancellationToken cancellationToken = default);

    Task<bool> RemoveColaboradorAsync(
        string instanceUuid,
        int idColaborador,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DocumentColaboracionInvitacionDto>> GetMisInvitacionesColaboracionAsync(
        string? idSigafi,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DocumentColaboracionInvitacionDto>> GetMisColaboracionesActivasAsync(
        string? idSigafi,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<DocenteDirectorioItemDto>> GetDocentesDirectorioAsync(
        string? query,
        string? excludeIdSigafi,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Evalúa cuántas firmas obligatorias de la política de la plantilla se han completado
    /// para la instancia indicada y determina si el documento debe pasar a estado Signed/Aprobado.
    /// </summary>
    Task<bool> HasCompletedAllRequiredSignaturesAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Ejecuta los validadores Strategy registrados para la plantilla de la instancia
    /// y devuelve el resultado de cumplimiento normativo sin mutar el estado.
    /// </summary>
    Task<DocumentValidationResult?> ValidateInstanceAsync(
        string instanceUuid,
        CancellationToken cancellationToken = default);
}
