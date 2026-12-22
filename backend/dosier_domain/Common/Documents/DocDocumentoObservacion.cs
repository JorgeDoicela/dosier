using dosier_domain.Common.MultiSystem;

namespace Dosier.Domain.Common.Documents;

/// <summary>
/// Observación disciplinar o normativa agnóstica asociada a cualquier instancia documental.
/// </summary>
public class DocDocumentoObservacion : ISystemScopedEntity
{
    public int IdObservacion { get; set; }
    public int IdSistema { get; set; } = SistemaIds.Dosier;
    public string Uuid { get; set; } = Guid.NewGuid().ToString();
    public string InstanceUuid { get; set; } = string.Empty;
    public string Seccion { get; set; } = string.Empty;
    public string Descripcion { get; set; } = string.Empty;
    public string Estado { get; set; } = "Pendiente";
    public int? IdUsuarioAutor { get; set; }
    public string? RolAutor { get; set; }
    public string? RespuestaDocente { get; set; }
    public DateTime FechaCreacion { get; set; } = DateTime.UtcNow;
    public DateTime? FechaSubsanacion { get; set; }
}
