namespace Dosier.Application.Common.Documents;

/// <summary>
/// Política agnóstica de autorización para lectura, edición y co-redacción CoWork
/// sobre cualquier instancia de doc_documentos_instancias.
/// </summary>
public interface IDocumentAccessPolicy
{
    Task<DocumentAccessRole> ResolveAccessRoleAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<bool> CanReadAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);

    Task<bool> CanEditAsync(
        string instanceUuid,
        int idUsuario,
        string? idSigafi,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);
}
